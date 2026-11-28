import { box, c, code, table } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const install: Page = {
  slug: "install",
  title: "Install",
  glyph: "npm",
  summary: "The peer dependencies thecasebook expects, the versions this repo tracks and the repo's own commands.",
  sections: [
    ["peers", "peers"],
    ["versions", "versions"],
    ["develop", "this repo"]
  ],
  body: [
    box(
      "Peers",
      `<p>Add ${c("thecasebook")} as a dev dependency. It expects these peer dependencies, which the app already has.</p>` +
        table(
          ["Peer", "Notes"],
          [
            [c("effect"), "4.1 or later"],
            [c("@effect/ui"), `a snapshot with ${c("Case")} and ${c("BrowserCase")} (Nov 27, 2026 or later)`],
            [c("vite"), "7 or later"],
            [c("@typeonce/effect-machine"), "optional, only for the Machine tab"]
          ]
        ) +
        `<p>thecasebook does not bundle Effect UI. The shell and the frames import the app's copy through the app's Vite server.</p>`,
      "peers"
    ),
    box(
      "Versions",
      `<p>This repo tracks the newest Effect UI snapshot, which is younger than the usual 7 day package age rule. Its ${c("pnpm-workspace.yaml")} sets ${c("minimumReleaseAge: 0")} for this repo only.</p>` +
        table(
          ["Package", "Version"],
          [
            [`${c("@effect/ui")}, ${c("@effect/ui-kit")}, ${c("@effect/ui-devtools")}`, `pkg.pr.new snapshot ${c("d795fa2")} (Effect-TS/ui main, committed 2026-11-27 19:25 UTC)`],
            [c("effect"), "4.1.7"],
            [c("@typeonce/effect-machine"), "0.47.1"],
            [c("vite"), "8.4.0"]
          ]
        ),
      "versions"
    ),
    box(
      "This repo",
      `<p>The checks and the example app run from the workspace root.</p>` +
        code(`
pnpm install
pnpm typecheck          # tsc --noEmit in each package
pnpm test               # vitest
pnpm check:isolation    # the plugin doesn't change the host app or its build
pnpm check:browser      # drives the gallery in Chromium
pnpm check:shoot        # shoot --diff passes twice, then fails after a CSS change
pnpm check:cli          # list, render, exit codes, dev
pnpm check:mcp          # an MCP client calls every tool
pnpm check:devtools     # thecasebook next to Effect UI DevTools
pnpm build              # compile packages/casebook to dist
pnpm check:pack         # pack it, install the tarball in a copy of the example, run it
pnpm -C examples/host-app dev   # the example app on port 5310`) +
        `<p>In the workspace the package's ${c("exports")} point at its TypeScript source, so edits need no build step. ${c("pnpm build")} compiles it to ${c("packages/casebook/dist")} with ${c("tsc")}, and a packed package points at that compiled JavaScript.</p>`,
      "develop"
    )
  ].join("\n")
}
