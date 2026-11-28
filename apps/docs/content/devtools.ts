import { box, c, code, info } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const devtools: Page = {
  slug: "devtools",
  title: "DevTools",
  glyph: "dev",
  summary: "thecasebook next to Effect UI DevTools in one Vite server.",
  sections: [
    ["basic", "basic info"],
    ["config", "config"],
    ["limits", "what it does not do"]
  ],
  body: [
    box(
      "Basic info",
      info([
        ["Runs next to", c("DevToolsVite.plugin")],
        ["Same server", "one Vite server for both"],
        ["Opt out", `${c("devtools: false")} on ${c("thecasebook()")}`]
      ]) +
        `<p>When the app's config has ${c("DevToolsVite.plugin")}, each gallery frame also sends its log and roots to DevTools. The DevTools overlay in the frame and the DevTools MCP tools (${c("get_state")}, ${c("show_entry")}, ${c("dispatch")} and the rest) then work on the case.</p>`,
      "basic"
    ),
    box(
      "Config",
      `<p>The example app's ${c("vite.devtools.config.ts")} is the test config for this. It lists both plugins in one config.</p>` +
        code(`
import { DevToolsVite } from "@effect/ui-devtools/node"
import { thecasebook } from "thecasebook/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    DevToolsVite.plugin({ port: 5319, workbench: { cases: "/src/**/*.cases.ts", setup: "/src/styles.css" } }),
    thecasebook({ cases: "/src/**/*.cases.ts", setup: "/src/styles.css" })
  ]
})`) +
        `<p>${c("pnpm check:devtools")} runs both in one Vite server and checks that DevTools holds the frame's session.</p>`,
      "config"
    ),
    box(
      "What it does not do",
      `<p>DevTools doesn't inspect the shell itself. Snapshot frames used by ${c("render")}, ${c("shoot")} and the MCP server hide the DevTools launcher, so screenshots are the same with or without it.</p>`,
      "limits"
    )
  ].join("\n")
}
