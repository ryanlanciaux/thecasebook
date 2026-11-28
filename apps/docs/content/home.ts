import { box, c, info, list, playground } from "../site/html.ts"
import { type Page } from "../site/pages.ts"
import { repoUrl } from "../site/layout.ts"

export const home: Page = {
  slug: "",
  title: "thecasebook",
  glyph: "[ ]",
  summary: "A component gallery for Effect UI apps. It lists an app's cases and renders each one live.",
  sections: [
    ["information", "information"],
    ["about", "about"],
    ["try-it", "try it"],
    ["pages", "pages"]
  ],
  body: [
    box(
      "Information",
      info([
        ["Name", "thecasebook"],
        ["Type", "component gallery for Effect UI apps"],
        ["Entries are", `${c("Case")} values from ${c("@effect/ui/testing")}`],
        ["Runs in", "the app's own Vite dev server"],
        ["Peers", `${c("effect")}, ${c("@effect/ui")}, ${c("vite")}`],
        ["Interfaces", "gallery, CLI, MCP server"],
        ["Licence", "MIT"],
        ["Source", `<a href="${repoUrl}">${repoUrl.replace("https://", "")}</a>`]
      ]),
      "information"
    ),
    box(
      "About",
      `<p>thecasebook lists the cases an app defines with ${c("Case.make")} from ${c("@effect/ui/testing")}. It renders each case live in an iframe at a real device size, in light or dark. Its panels show the component's props, its Model, its message log, its problems and, when the Model is an effect-machine snapshot, its state chart.</p>` +
        `<p>It runs inside the app's own Vite dev server and uses the app's own copy of Effect UI. A gallery entry is a ${c("Case")}, so the same cases run in tests and in the gallery. A CLI and an MCP server render any case to a PNG, and ${c("thecasebook shoot")} does visual regression.</p>`,
      "about"
    ),
    box(
      "Try it",
      `<p>The box below is the gallery itself. The cases are Button, Input, Checkbox and Dialog from ${c("@effect/ui-kit")}. Press the button, then switch to another case in the sidebar.</p>` +
        playground("Button/primary", { height: 480 }),
      "try-it"
    ),
    box(
      "Pages",
      list([
        `<a href="/getting-started/">Getting started</a>: the four steps from install to a first case.`,
        `<a href="/install/">Install</a>: peer dependencies and the versions this repo tracks.`,
        `<a href="/vite-plugin/">Vite plugin</a>: the options and what the plugin leaves alone.`,
        `<a href="/writing-cases/">Writing cases</a>: ${c("Case.make")}, metadata, wrappers and machines.`,
        `<a href="/gallery/">Playground</a>: the gallery's panels, devices and URLs.`,
        `<a href="/cli/">CLI</a>: ${c("dev")}, ${c("list")}, ${c("render")}, ${c("shoot")} and ${c("mcp")}.`,
        `<a href="/mcp/">MCP</a>: the five tools.`,
        `<a href="/devtools/">DevTools</a>: thecasebook next to Effect UI DevTools.`
      ]),
      "pages"
    )
  ].join("\n")
}
