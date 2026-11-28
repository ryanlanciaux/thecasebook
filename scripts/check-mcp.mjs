// MCP check: starts `thecasebook mcp` in the example app over stdio with the
// official MCP client, lists the tools, calls list_cases, render_case and
// get_case_state, and checks that render_case returns a PNG.
//
// Run: pnpm check:mcp
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"
import { hostApp } from "./lib.mjs"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const transport = new StdioClientTransport({ command: "node_modules/.bin/thecasebook", args: ["mcp"], cwd: hostApp, stderr: "pipe" })
const client = new Client({ name: "thecasebook-check", version: "0.0.0" })
try {
  await client.connect(transport)
  const tools = (await client.listTools()).tools.map((t) => t.name).sort()
  const expected = ["diff_case", "get_case_state", "list_cases", "render_case", "send_messages"]
  check(JSON.stringify(tools) === JSON.stringify(expected), `tools: ${tools.join(", ")}`)

  const listed = await client.callTool({ name: "list_cases", arguments: {} })
  const cases = JSON.parse(listed.content[0].text)
  check(cases.some((c) => c.id === "Button/disabled"), `list_cases returns ${cases.length} cases`)

  const rendered = await client.callTool({
    name: "render_case",
    arguments: { id: "Button/disabled", theme: "dark", device: "iphone-se" }
  })
  const image = rendered.content.find((c) => c.type === "image")
  check(image?.mimeType === "image/png", "render_case returns image content")
  const png = PNG.sync.read(Buffer.from(image.data, "base64"))
  check(png.width === 375 && png.height === 667, `the PNG is the device size (${png.width}x${png.height})`)
  const report = JSON.parse(rendered.content.find((c) => c.type === "text").text)
  check(report.status === "ok" && report.props.disabled === true && report.theme === "dark", "render_case returns the JSON report")

  const state = await client.callTool({ name: "get_case_state", arguments: { id: "SearchPanel/results" } })
  const parsed = JSON.parse(state.content[0].text)
  check(parsed.model.state.path === "Ready" && parsed.log.length > 0, "get_case_state returns the Model and the log")

  const missing = await client.callTool({ name: "render_case", arguments: { id: "Nope/x" } })
  check(missing.isError === true, "render_case of an unknown case is an error")

  // render_case at a log entry: SearchPanel/results paused at its Mounted entry.
  const imageOf = (result, n = 0) => PNG.sync.read(Buffer.from(result.content.filter((c) => c.type === "image")[n].data, "base64"))
  const live = await client.callTool({ name: "render_case", arguments: { id: "SearchPanel/results", device: "iphone-se" } })
  const paused = await client.callTool({ name: "render_case", arguments: { id: "SearchPanel/results", device: "iphone-se", at: 2 } })
  const pausedReport = JSON.parse(paused.content.find((c) => c.type === "text").text)
  const a = imageOf(live)
  const b = imageOf(paused)
  const changed = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.1 })
  check(pausedReport.at === 2 && changed > 0, `render_case with at shows an earlier state (${changed} pixels differ from live)`)

  // send_messages.
  const sent = await client.callTool({
    name: "send_messages",
    arguments: { id: "SearchPanel/idle", messages: [{ _tag: "UpdatedQuery", draft: "mcp" }, { _tag: "SubmittedSearch" }] }
  })
  const sentReport = JSON.parse(sent.content.find((c) => c.type === "text").text)
  check(
    sentReport.sent.count === 2 && sentReport.model.state.path === "Ready" && sentReport.model.state.value.items[0] === "mcp guide",
    `send_messages reaches the Model the messages lead to (${sentReport.model?.state?.path})`
  )
  const refused = await client.callTool({ name: "send_messages", arguments: { id: "SearchPanel/idle", messages: [{ _tag: "Nope" }] } })
  check(refused.isError === true, "send_messages refuses a message the Schema rejects")

  // diff_case against a baseline folder.
  const dir = mkdtempSync(join(tmpdir(), "thecasebook-mcp-"))
  try {
    const before = await client.callTool({ name: "diff_case", arguments: { id: "Button/primary", baseline: dir } })
    check(before.isError === true && before.content[0].text.includes("missingBaseline"), "diff_case without a baseline says so")
    const shot = await client.callTool({ name: "render_case", arguments: { id: "Button/primary" } })
    writeFileSync(join(dir, "Button--primary--light--desktop.png"), Buffer.from(shot.content[0].data, "base64"))
    const same = await client.callTool({ name: "diff_case", arguments: { id: "Button/primary", baseline: dir } })
    check(JSON.parse(same.content[0].text).status === "match", "diff_case matches its baseline")
    const other = await client.callTool({ name: "render_case", arguments: { id: "Button/danger" } })
    writeFileSync(join(dir, "Button--primary--light--desktop.png"), Buffer.from(other.content[0].data, "base64"))
    const differs = await client.callTool({ name: "diff_case", arguments: { id: "Button/primary", baseline: dir } })
    check(
      JSON.parse(differs.content[0].text).status === "mismatch" && differs.content.filter((c) => c.type === "image").length === 2,
      "diff_case reports a mismatch with a diff image"
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
} catch (error) {
  failures.push(String(error))
  console.log("FAIL " + String(error))
} finally {
  await client.close()
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll MCP checks passed.")
