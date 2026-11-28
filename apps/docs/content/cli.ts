import { box, c, code, info, list } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const cli: Page = {
  slug: "cli",
  title: "CLI",
  glyph: "$_",
  summary: "The thecasebook command: dev, list, render, shoot and mcp.",
  sections: [
    ["basic", "basic info"],
    ["commands", "commands"],
    ["render", "render"],
    ["shoot", "shoot"]
  ],
  body: [
    box(
      "Basic info",
      info([
        ["Run it in", "the app's folder"],
        ["Dev server", `starts the app's Vite dev server with the plugin, adding the plugin for that run if the config lacks it`],
        ["Port", `the first free port of 5316 to 5319`],
        ["Existing server", `${c("--url http://127.0.0.1:5173")}`]
      ]),
      "basic"
    ),
    box(
      "Commands",
      code(`
thecasebook dev
thecasebook list [--json]
thecasebook render Button/disabled --theme dark --device iphone-se --out button.png --json
thecasebook render SearchPanel/results --at 2
thecasebook render ProfileForm/filled --send '[{"_tag":"UpdatedNote","note":"Hi"},{"_tag":"ClickedSubmit"}]'
thecasebook shoot --out .thecasebook/shots --diff baseline --tolerance 0.001 --only "Button/*" --themes light,dark --devices desktop,iphone-16-pro
thecasebook shoot --diff baseline --update
thecasebook mcp`) +
        `<p>${c("dev")} serves the gallery without editing the app's Vite config, until Ctrl-C.</p>`,
      "commands"
    ),
    box(
      "render",
      `<p>${c("render")} loads the frame page headless at the device size, waits for its ready marker and saves a PNG.</p>` +
        list([
          `${c("--json")} prints the Model, props, problems and the tail of the log.`,
          `${c("--at <seq>")} paints the page as it was at a log entry, using the numbers in the Log tab or the JSON log.`,
          `${c("--send <json>")} sends messages to the component after it mounts, decoded with its message Schema, and waits for the log to go quiet.`,
          `It exits 1 for an unknown case, a timeout or a refused message.`
        ]),
      "render"
    ),
    box(
      "shoot",
      `<p>${c("shoot")} renders every case x theme x device and writes ${c("report.json")} next to the PNGs. The default themes are ${c("light,dark")} and the default devices are ${c("desktop,tablet,iphone-16-pro")}.</p>` +
        list([
          `With ${c("--diff")} it compares each PNG with the baseline using pixelmatch, writes a ${c(".diff.png")} for each mismatch, and exits 1 on a mismatch or a missing baseline. ${c("--update")} writes the baseline instead.`,
          `Shots use device pixel ratio 1, reduced motion, no animations, transitions or caret, and wait for fonts.`,
          `Two pages render at once (${c("--concurrency")}). 132 shots of the example app take about 45 seconds.`
        ]),
      "shoot"
    )
  ].join("\n")
}
