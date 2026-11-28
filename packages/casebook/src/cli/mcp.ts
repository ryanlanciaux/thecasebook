/**
 * `thecasebook mcp`: an MCP server over stdio with `list_cases`,
 * `render_case` and `get_case_state`. It starts the app's Vite dev server
 * (or uses `--url`) and Chromium on the first call, and stops both when the
 * client disconnects.
 */
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import type { Browser } from "playwright"
import { z } from "zod"
import { defaultDevice } from "../devices.ts"
import { deviceOrThrow, launchBrowser, loadFrame, newPage, readCatalog, renderCase, type Server, shotName, startServer } from "./runtime.ts"
import { comparePng } from "./shoot.ts"

export const runMcp = async (options: { readonly root: string; readonly url: string | undefined; readonly port: number | undefined }) => {
  let started: Promise<{ server: Server; browser: Browser }> | undefined
  const ready = () =>
    (started ??= (async () => {
      const server = await startServer({ root: options.root, url: options.url, port: options.port })
      const browser = await launchBrowser()
      return { server, browser }
    })())

  const mcp = new McpServer({ name: "thecasebook", version: "0.0.0" })

  mcp.registerTool(
    "list_cases",
    {
      description: "List every case the app defines with Case.make: its id (<Component>/<key>), group, title and file.",
      inputSchema: {}
    },
    async () => {
      const { server, browser } = await ready()
      const catalog = await readCatalog(browser, server)
      return { content: [{ type: "text", text: JSON.stringify(catalog, null, 2) }] }
    }
  )

  const theme = z.enum(["light", "dark"]).optional().describe("light (default) or dark")
  const device = z.string().optional().describe("A device id (desktop, laptop, tablet, iphone-16-pro, iphone-se, pixel-8) or WxH")

  mcp.registerTool(
    "render_case",
    {
      description:
        "Render one case in headless Chromium at a device size and theme. Returns a PNG of the case and a JSON report with the Model, props, problems and the tail of the message log.",
      inputSchema: {
        id: z.string().describe("The case id, <Component>/<key>, such as Button/disabled"),
        theme,
        device,
        at: z.number().int().optional().describe("Show the case paused at this log entry (a seq from get_case_state)")
      }
    },
    async ({ id, theme, device, at }) => {
      const { server, browser } = await ready()
      const { png, report } = await renderCase(browser, server, id, theme ?? "light", deviceOrThrow(device ?? defaultDevice), { at })
      return {
        content: [
          { type: "image", data: png.toString("base64"), mimeType: "image/png" },
          { type: "text", text: JSON.stringify(report, null, 2) }
        ],
        isError: report.status === "notFound"
      }
    }
  )

  mcp.registerTool(
    "get_case_state",
    {
      description: "Mount one case and return its Model, props, problems and message log, without a screenshot.",
      inputSchema: { id: z.string().describe("The case id, <Component>/<key>"), theme }
    },
    async ({ id, theme }) => {
      const { server, browser } = await ready()
      const page = await newPage(browser, deviceOrThrow(defaultDevice), theme ?? "light")
      try {
        const { state, timedOut } = await loadFrame(page, server, id, { theme: theme ?? "light", snapshot: true })
        const result = {
          id,
          timedOut,
          model: state.model,
          props: state.props,
          problems: state.problems,
          log: state.log.map(({ seq, tag, path, summary }) => ({ seq, tag, path, summary }))
        }
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] }
      } finally {
        await page.close()
      }
    }
  )

  mcp.registerTool(
    "send_messages",
    {
      description:
        "Mount a case, send messages to its component in order (decoded with the component's message Schema, as JSON such as {\"_tag\": \"ClickedSave\"}), " +
        "wait for the log to go quiet, and return a PNG and the JSON report with the Model it reached.",
      inputSchema: {
        id: z.string().describe("The case id, <Component>/<key>"),
        messages: z.array(z.record(z.string(), z.unknown())).describe("The messages, as JSON objects with a _tag"),
        theme,
        device
      }
    },
    async ({ id, messages, theme, device }) => {
      const { server, browser } = await ready()
      const { png, report } = await renderCase(browser, server, id, theme ?? "light", deviceOrThrow(device ?? defaultDevice), { messages })
      return {
        content: [
          { type: "image", data: png.toString("base64"), mimeType: "image/png" },
          { type: "text", text: JSON.stringify(report, null, 2) }
        ],
        isError: report.status === "notFound" || report.status === "rejected"
      }
    }
  )

  mcp.registerTool(
    "diff_case",
    {
      description:
        "Render a case and compare it with its baseline PNG from thecasebook shoot --diff <dir> --update. " +
        "Returns the match result, the new PNG and, on a mismatch, a diff image with the changed pixels in red.",
      inputSchema: {
        id: z.string().describe("The case id, <Component>/<key>"),
        theme,
        device,
        baseline: z.string().optional().describe("The baseline folder, relative to the app. Default .thecasebook/baseline"),
        tolerance: z.number().optional().describe("Share of pixels that may differ. Default 0.001")
      }
    },
    async ({ id, theme, device, baseline, tolerance }) => {
      const { server, browser } = await ready()
      const resolved = deviceOrThrow(device ?? defaultDevice)
      const { png, report } = await renderCase(browser, server, id, theme ?? "light", resolved)
      const file = join(resolve(options.root, baseline ?? ".thecasebook/baseline"), shotName(id, theme ?? "light", resolved.id))
      if (!existsSync(file)) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ id, status: "missingBaseline", baseline: file, report }, null, 2) },
            { type: "image", data: png.toString("base64"), mimeType: "image/png" }
          ],
          isError: true
        }
      }
      const compared = comparePng(png, readFileSync(file))
      const limit = tolerance ?? 0.001
      const status = compared.sameSize && compared.ratio <= limit ? "match" : "mismatch"
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ id, status, diffPixels: compared.pixels, diffRatio: compared.ratio, tolerance: limit, baseline: file, report }, null, 2)
          },
          { type: "image", data: png.toString("base64"), mimeType: "image/png" },
          ...(status === "mismatch" && compared.diff !== undefined
            ? [{ type: "image" as const, data: compared.diff.toString("base64"), mimeType: "image/png" }]
            : [])
        ]
      }
    }
  )

  const transport = new StdioServerTransport()
  const shutdown = async () => {
    if (started !== undefined) {
      const { server, browser } = await started.catch(() => ({ server: undefined, browser: undefined }))
      await browser?.close()
      await server?.close()
    }
    process.exit(0)
  }
  transport.onclose = () => void shutdown()
  process.stdin.on("end", () => void shutdown())
  process.on("SIGINT", () => void shutdown())
  process.on("SIGTERM", () => void shutdown())
  await mcp.connect(transport)
}
