import { box, c, code, table } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const mcp: Page = {
  slug: "mcp",
  title: "MCP",
  glyph: "mcp",
  summary: "thecasebook mcp is an MCP server over stdio with five tools.",
  sections: [
    ["tools", "tools"],
    ["config", "config"],
    ["lifecycle", "lifecycle"]
  ],
  body: [
    box(
      "Tools",
      `<p>${c("thecasebook mcp")} is an MCP server over stdio with five tools.</p>` +
        table(
          ["Tool", "Does"],
          [
            [c("list_cases"), "every case, with its group, title and file"],
            [c("render_case"), `${c("{ id, theme?, device?, at? }")}: a PNG of the case as image content, and the JSON report as text`],
            [c("get_case_state"), `${c("{ id, theme? }")}: the Model, props, problems and log, without a screenshot`],
            [c("send_messages"), `${c("{ id, messages, theme?, device? }")}: mounts the case, sends the messages to its component, and returns a PNG and the report with the Model they led to`],
            [c("diff_case"), `${c("{ id, theme?, device?, baseline?, tolerance? }")}: compares a render with its baseline PNG (default folder ${c(".thecasebook/baseline")}, as written by ${c("shoot --diff .thecasebook/baseline --update")}) and returns the result, the PNG and a diff image on a mismatch`]
          ]
        ),
      "tools"
    ),
    box(
      "Config",
      `<p>An example ${c(".mcp.json")} in the app's folder:</p>` +
        code(`
{
  "mcpServers": {
    "thecasebook": { "command": "npx", "args": ["thecasebook", "mcp"] }
  }
}`),
      "config"
    ),
    box(
      "Lifecycle",
      `<p>The server starts the dev server and Chromium on the first call and stops both when the client disconnects. Chromium is ${c("$CHROMIUM")}, then ${c("/usr/bin/chromium")}, then Playwright's own.</p>`,
      "lifecycle"
    )
  ].join("\n")
}
