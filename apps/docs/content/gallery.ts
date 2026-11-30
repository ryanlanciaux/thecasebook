import { box, c, code, list, playground, table } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const gallery: Page = {
  slug: "gallery",
  title: "Playground",
  glyph: "live",
  summary: "The gallery: sidebar, stage, devices, themes, the five panels and the URL of every view.",
  sections: [
    ["live", "live playground"],
    ["layout", "layout"],
    ["panels", "panels"],
    ["urls", "urls"],
    ["static", "on this site"]
  ],
  body: [
    box(
      "Live playground",
      `<p>Open the Controls tab and change a prop, or open the Log tab and press the Dialog's trigger. Everything in the box is the running gallery.</p>` +
        playground("Dialog/closed", { height: 560, query: "tab=log", previewHeight: 320 }),
      "live"
    ),
    box(
      "Layout",
      list([
        `<b>Sidebar:</b> cases grouped by ${c("group")} and component. ${c("/")} focuses the search. Up and Down move through the list from the search field or the list.`,
        `<b>Case chips</b> above the stage switch between a component's cases.`,
        `<b>Stage:</b> defaults to Responsive (fills the stage at 1:1 with no frame). Pick a fixed device to give the iframe that device's real size, scaled with a CSS transform only.`,
        `<b>Top bar:</b> device, Fit or 100% zoom (for fixed devices), the case theme, copy link, and the gallery's own theme (Auto follows the system).`
      ]) +
        `<p>Devices: Responsive (default), Desktop 1440x900, Laptop 1280x800, Tablet 820x1180, iPhone 16 Pro 402x874, iPhone SE 375x667, Pixel 8 412x915, and a custom size.</p>`,
      "layout"
    ),
    box(
      "Panels",
      table(
        ["Tab", "Shows"],
        [
          ["Controls", `A form derived from the props Schema. Strings, numbers, booleans, literal unions, structs, optional keys and nullable values get their own inputs. Anything else is edited as JSON. The frame decodes every edit with the Schema and applies it with ${c("root.setProps")}. Reset restores the case's props. "Save as case" writes a ${c("Case.make")} entry for the current props and Model.`],
          ["Model", "The live Model as a tree. Edit restarts the case from an edited Model, decoded with the Model Schema."],
          ["Log", `The frame's message log, newest first, filtered by instance. The slider and the rows show the page at an entry with ${c("Controllable.pause")}, a frozen copy while the live tree keeps running. Resume goes back to live. Replay remounts the case and sends the recorded DOM and dispatched messages again. Check replay runs ${c("Story.fromLog")} and reports "Reproduces" or the first divergence.`],
          ["Machine", `The state chart with the active state lit. A transition whose event tag is also a payload-free message of the component sends that message.`],
          ["Problems", `Case files that failed to load, duplicate case names, mount failures, missing services and ${c("Failed")} log entries.`]
        ]
      ),
      "panels"
    ),
    box(
      "URLs",
      `<p>Every view has a URL, kept in the hash so the host's router never sees it:</p>` +
        code(`/__thecasebook/#/SearchPanel/loading?theme=dark&device=iphone-16-pro&tab=log&at=4`),
      "urls"
    ),
    box(
      "On this site",
      `<p>The plugin serves the gallery from a dev server. To show it on a static page, this site builds the same shell and frame entries as ordinary pages: ${c("/playground/")} is the shell and ${c("/playground/frame/<Component>/<key>")} is the frame, both from ${c("apps/docs/playground")}. The code that runs is thecasebook's own ${c("thecasebook/shell")} and ${c("thecasebook/frame")}. A project's own gallery is still served by its dev server at ${c("/__thecasebook/")}.</p>`,
      "static"
    )
  ].join("\n")
}
