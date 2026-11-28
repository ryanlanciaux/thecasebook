import { box, c, code, info, playground } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const gettingStarted: Page = {
  slug: "getting-started",
  title: "Getting started",
  glyph: "1 2 3",
  summary: "Add thecasebook to an Effect UI app, start the dev server and open the gallery.",
  sections: [
    ["basic", "basic info"],
    ["steps", "steps"],
    ["first-case", "a first case"]
  ],
  body: [
    box(
      "Basic info",
      info([
        ["You need", `an app with ${c("effect")} 4.1 or later, ${c("@effect/ui")} and ${c("vite")} 7 or later`],
        ["You get", `a gallery at ${c("/__thecasebook/")} on the app's dev server`],
        ["Build output", `unchanged: the plugin applies to ${c("vite dev")} only`]
      ]),
      "basic"
    ),
    box(
      "Steps",
      `<ol>` +
        `<li><b>Install.</b> Add ${c("thecasebook")} as a dev dependency. The <a href="/install/">install page</a> lists the peers it expects. The package in the repo is marked private at version 0.0.0, so the example app uses it through the workspace.</li>` +
        `<li><b>Add the plugin</b> to the app's Vite config:${code(`
import { thecasebook } from "thecasebook/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    thecasebook({
      cases: "/src/**/*.cases.ts", // the default
      setup: "/src/styles.css" // modules the frame imports first
    })
  ]
})`)}</li>` +
        `<li><b>Run the app's dev server</b> and open ${c("/__thecasebook/")}.</li>` +
        `<li><b>Write cases.</b> Any module that matches the ${c("cases")} glob and exports what ${c("Case.make")} returns shows up in the sidebar.</li>` +
        `</ol>`,
      "steps"
    ),
    box(
      "A first case",
      `<p>A case module exports what ${c("Case.make")} returns. ${c("Thecasebook.meta")} adds a group and a title for the sidebar.</p>` +
        code(`
import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { Button } from "./Button.ts"

export const ButtonCases = Thecasebook.meta(
  Case.make(Button, {
    primary: { props: { label: "Save", variant: "primary", disabled: false } },
    disabled: { props: { label: "Save", variant: "primary", disabled: true } }
  }),
  { group: "Basics", title: "Button" }
)`) +
        `<p>Below is the gallery on a Checkbox case from this site. Tick the box and watch the Model tab.</p>` +
        playground("Checkbox/unchecked", { height: 440, query: "tab=model" }),
      "first-case"
    )
  ].join("\n")
}
