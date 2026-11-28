import { box, c, code, info, list } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const vitePlugin: Page = {
  slug: "vite-plugin",
  title: "Vite plugin",
  glyph: "vite",
  summary: "The thecasebook() plugin: where it serves the gallery, its options and what it leaves alone.",
  sections: [
    ["basic", "basic info"],
    ["options", "options"],
    ["isolation", "what it leaves alone"]
  ],
  body: [
    box(
      "Basic info",
      info([
        ["Import", `${c("thecasebook/vite")}`],
        ["Applies to", `${c("vite dev")} only. It adds nothing to ${c("vite build")}`],
        ["Gallery", c("/__thecasebook/")],
        ["Frames", c("/__thecasebook/frame/<Component>/<key>")],
        ["Case discovery", c("import.meta.glob")]
      ]) +
        code(`
import { thecasebook } from "thecasebook/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    thecasebook({
      cases: "/src/**/*.cases.ts", // the default
      setup: "/src/styles.css"
    })
  ]
})`),
      "basic"
    ),
    box(
      "Options",
      list([
        `${c("cases")}: a glob or a list of globs for case modules. The default is ${c("/src/**/*.cases.ts")}.`,
        `${c("setup")}: modules the frame page imports before the cases. Only the frame page imports them, so the app's global CSS never reaches the shell.`,
        `${c("theme")}: how a frame shows dark mode. By default the ${c("dark")} class is toggled on the frame's ${c("<html>")}. ${c("{ darkClass, lightClass, attribute }")} changes that, for example ${c('{ attribute: "data-theme" }')}.`,
        `${c("path")}: where the gallery is served, ${c("/__thecasebook/")} by default.`,
        `${c("devtools")}: whether frames feed Effect UI DevTools. By default they do when the app's config has ${c("DevToolsVite.plugin")}. Pass ${c("false")} to keep frames out of DevTools.`
      ]),
      "options"
    ),
    box(
      "What it leaves alone",
      `<p>The plugin does not change the app's ${c("index.html")}, root, router or styles. ${c("pnpm check:isolation")} checks this for the example app:</p>` +
        list([
          `the app's routes have the same DOM and 0 different pixels with and without the plugin,`,
          `the shell page has none of the app's CSS, and the app's pages and the frame have none of the shell's,`,
          `${c("vite build")} output is byte for byte the same with and without the plugin and contains no thecasebook code.`
        ]),
      "isolation"
    )
  ].join("\n")
}
