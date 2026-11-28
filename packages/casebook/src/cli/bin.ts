#!/usr/bin/env node
/**
 * The `thecasebook` command. Run it in the app's folder.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { defaultDevice, devices } from "../devices.ts"
import type { Theme } from "../url.ts"
import { runMcp } from "./mcp.ts"
import { deviceOrThrow, launchBrowser, readCatalog, renderCase, startServer, shotName } from "./runtime.ts"
import { shoot } from "./shoot.ts"

const usage = `Usage: thecasebook <command> [options]

Commands:
  dev                        Start the app's dev server with the gallery, until Ctrl-C.
  list                       Print every case.
  render <Component/key>     Screenshot one case.
  shoot                      Screenshot every case x theme x device, with an optional diff.
  mcp                        Run an MCP server over stdio.

Common options:
  --url <url>                Use a running dev server instead of starting the app's Vite.
  --port <n>                 Port for the dev server thecasebook starts (default: first free of 5316-5319).
  --json                     Print JSON.

render:
  --theme light|dark         Default light.
  --device <id|WxH>          Default desktop. Devices: ${devices.map((d) => d.id).join(", ")}.
  --out <file.png>           Default .thecasebook/<Component>--<key>--<theme>--<device>.png.
  --at <seq>                 Show the case paused at this log entry (see the Log tab or --json).
  --send <json>              A JSON array of messages to send to the component after it mounts.

shoot:
  --out <dir>                Default .thecasebook/shots.
  --diff <baselineDir>       Compare with the PNGs in this folder. Exit 1 on a mismatch or a missing baseline.
  --update                   Write the shots into the baseline folder instead of failing.
  --tolerance <ratio>        Share of pixels that may differ. Default 0.001.
  --only <glob>              Only cases whose id matches, such as "Button/*". Repeat or separate with commas.
  --themes <list>            Default light,dark.
  --devices <list>           Default desktop,tablet,iphone-16-pro.
  --concurrency <n>          Pages rendering at once, 1 to 4. Default 2.
`

const booleans = new Set(["json", "update", "help"])

const parse = (argv: ReadonlyArray<string>) => {
  const positional: Array<string> = []
  const flags = new Map<string, Array<string>>()
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=")
      const name = eq < 0 ? arg.slice(2) : arg.slice(2, eq)
      let value: string
      if (eq >= 0) value = arg.slice(eq + 1)
      else if (booleans.has(name)) value = "true"
      else {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith("--")) throw new Error(`--${name} needs a value.`)
        value = next
        i++
      }
      flags.set(name, [...(flags.get(name) ?? []), value])
    } else positional.push(arg)
  }
  const one = (name: string) => flags.get(name)?.at(-1)
  const list = (name: string) => (flags.get(name) ?? []).flatMap((v) => v.split(",")).map((v) => v.trim()).filter((v) => v !== "")
  return { positional, one, list, has: (name: string) => flags.has(name) }
}

const themesOf = (values: ReadonlyArray<string>): Array<Theme> =>
  values.map((value) => {
    if (value !== "light" && value !== "dark") throw new Error(`Unknown theme "${value}". Use light or dark.`)
    return value
  })

const main = async () => {
  const args = parse(process.argv.slice(2))
  const command = args.positional[0]
  if (command === undefined || args.has("help")) {
    process.stdout.write(usage)
    return command === undefined && !args.has("help") ? 1 : 0
  }
  const root = process.cwd()
  const url = args.one("url")
  const portText = args.one("port")
  const port = portText === undefined ? undefined : Number(portText)
  const json = args.has("json")

  if (command === "mcp") {
    await runMcp({ root, url, port })
    return undefined
  }

  if (command === "dev") {
    if (url !== undefined) throw new Error("dev starts its own server, so it takes no --url.")
    const server = await startServer({ root, port })
    process.stdout.write(`thecasebook: ${server.url}${server.base}\n`)
    await new Promise<void>((resolve) => {
      process.once("SIGINT", resolve)
      process.once("SIGTERM", resolve)
    })
    await server.close()
    return 0
  }

  const server = await startServer({ root, url, port })
  const browser = await launchBrowser()
  try {
    switch (command) {
      case "list": {
        const catalog = await readCatalog(browser, server)
        if (json) process.stdout.write(JSON.stringify(catalog, null, 2) + "\n")
        else {
          const width = Math.max(...catalog.map((c) => c.id.length))
          for (const info of catalog) process.stdout.write(`${info.id.padEnd(width)}  ${info.group} / ${info.title}  ${info.file}\n`)
        }
        return 0
      }
      case "render": {
        const id = args.positional[1]
        if (id === undefined || !id.includes("/")) throw new Error("render needs a case id, <Component>/<key>.")
        const theme = themesOf([args.one("theme") ?? "light"])[0]!
        const device = deviceOrThrow(args.one("device") ?? defaultDevice)
        const out = resolve(args.one("out") ?? `.thecasebook/${shotName(id, theme, device.id)}`)
        const atText = args.one("at")
        const at = atText === undefined ? undefined : Number(atText)
        if (at !== undefined && !Number.isInteger(at)) throw new Error("--at takes a log entry number.")
        const sendText = args.one("send")
        let messages: Array<unknown> | undefined
        if (sendText !== undefined) {
          const parsed: unknown = JSON.parse(sendText)
          if (!Array.isArray(parsed)) throw new Error("--send takes a JSON array of messages.")
          messages = parsed
        }
        const { png, report } = await renderCase(browser, server, id, theme, device, { at, messages })
        mkdirSync(dirname(out), { recursive: true })
        writeFileSync(out, png)
        if (json) process.stdout.write(JSON.stringify({ ...report, out }, null, 2) + "\n")
        else {
          process.stdout.write(`${report.status}  ${out}\n`)
          for (const problem of report.problems) process.stdout.write(`  ${problem.kind}: ${problem.message}\n`)
          if (report.sent?.error !== undefined) process.stdout.write(`  ${report.sent.error}\n`)
        }
        return report.status === "notFound" || report.status === "timeout" || report.status === "rejected" ? 1 : 0
      }
      case "shoot": {
        const tolerance = Number(args.one("tolerance") ?? "0.001")
        if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error("--tolerance takes a number, such as 0.001.")
        const themes = themesOf(args.list("themes").length > 0 ? args.list("themes") : ["light", "dark"])
        const deviceIds = args.list("devices").length > 0 ? args.list("devices") : ["desktop", "tablet", "iphone-16-pro"]
        const report = await shoot(
          browser,
          server,
          {
            out: args.one("out") ?? ".thecasebook/shots",
            diff: args.one("diff"),
            update: args.has("update"),
            tolerance,
            only: args.list("only"),
            themes,
            devices: deviceIds,
            concurrency: Number(args.one("concurrency") ?? "2")
          },
          (line) => {
            if (!json) process.stdout.write(line + "\n")
          }
        )
        if (json) process.stdout.write(JSON.stringify(report, null, 2) + "\n")
        else {
          const s = report.summary
          process.stdout.write(
            `\n${s.total} shots: ${s.ok} ok, ${s.problems} with problems, ${s.updated} updated, ${s.mismatch} mismatched, ` +
              `${s.missingBaseline} without a baseline, ${s.timeout} timed out, ${s.error} failed.\n`
          )
        }
        return report.summary.failed > 0 ? 1 : 0
      }
      default:
        throw new Error(`Unknown command "${command}".\n\n${usage}`)
    }
  } finally {
    await browser.close()
    await server.close()
  }
}

main().then(
  (code) => {
    if (code !== undefined) process.exit(code)
  },
  (error) => {
    process.stderr.write(`thecasebook: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  }
)
