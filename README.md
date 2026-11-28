# thecasebook

thecasebook is a component gallery for Effect UI apps. It lists the cases an app defines with `Case.make` from `@effect/ui/testing`, renders each one live in an iframe at a real device size, in light or dark, and shows panels for the component's props, its Model, its message log, its problems and, when the Model is an effect-machine snapshot, its state chart.

It runs inside the app's own Vite dev server and uses the app's own copy of Effect UI. A gallery entry is a `Case`, so the same cases run in tests (`HtmlPlay.fromCase`) and in the gallery. A CLI and an MCP server render any case to a PNG, and `thecasebook shoot` does visual regression.

## Layout of this repo

- `packages/casebook`: the package an app installs.
- `examples/host-app`: a small Effect UI + Tailwind 4 app with cases, used as the test bed.
- `scripts`: the checks (`check:isolation`, `check:browser`, `check:shoot`, `check:mcp`) and the Phase 0 spike runner.
- `apps/docs`: the docs site, a static Vite build with a live playground (see below).
- `docs`: the plan, the spike write-up and the status.

## Install into an app

Add `thecasebook` as a dev dependency. It expects these peer dependencies, which the app already has:

| Peer | Notes |
| --- | --- |
| `effect` | 4.1 or later |
| `@effect/ui` | a snapshot with `Case` and `BrowserCase` (Nov 27, 2026 or later) |
| `vite` | 7 or later |
| `@typeonce/effect-machine` | optional, only for the Machine tab |

thecasebook does not bundle Effect UI. The shell and the frames import the app's copy through the app's Vite server.

Add the plugin to the app's Vite config. It applies to `vite dev` only and adds nothing to `vite build`:

```ts
import { thecasebook } from "thecasebook/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [
    thecasebook({
      cases: "/src/**/*.cases.ts", // the default
      setup: "/src/styles.css" // modules the frame imports first, such as the app's CSS
    })
  ]
})
```

Then run the app's dev server and open `/__thecasebook/`. Plugin options:

- `cases`: a glob or a list of globs for case modules.
- `setup`: modules the frame page imports before the cases. Only the frame page imports them, so the app's global CSS never reaches the shell.
- `theme`: how a frame shows dark mode. By default the `dark` class is toggled on the frame's `<html>`. `{ darkClass, lightClass, attribute }` changes that, for example `{ attribute: "data-theme" }`.
- `path`: where the gallery is served, `/__thecasebook/` by default.

The plugin does not change the app's index.html, root, router or styles. `pnpm check:isolation` checks this for the example app.

## Writing cases

A case module exports what `Case.make` returns. `Thecasebook.meta` attaches optional metadata and returns the same record, so tests can keep using it.

```ts
import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { Button } from "./Button.ts"

export const ButtonCases = Thecasebook.meta(
  Case.make(Button, {
    primary: { props: { label: "Save", variant: "primary", disabled: false } },
    disabled: { props: { label: "Save", variant: "primary", disabled: true } }
  }),
  { group: "Basics", title: "Button" }
)
```

Metadata fields:

- `title` and `group`: where the component shows in the sidebar. A component shows once: when its cases are spread over several records, the first record that sets `group` or `title` decides.
- `layout`: `centered` (the default), `padded` (top left with space around it) or `fullscreen` (for pages).
- `controls: { hide: ["field"] }`: props the Controls tab leaves out.
- `wrap`: providers to mount around the case. See below.
- `machine`: the effect-machine definition behind the Model. See below.

### Components that need a provider

A component that reads shared state needs its owner mounted above it. Define the providers once with `Thecasebook.wrapper` and call `child()` where the case's component goes:

```ts
const InSession = Thecasebook.wrapper("InSession", (h, child) =>
  SessionProvider(h, { props: { user: ada }, view: () => child() }))

export const AccountPageCases = Thecasebook.meta(
  Case.make(AccountPage, {
    billing: { props: {}, model: { tab: "billing", confirmingSignOut: false } },
    viaMessages: { props: {}, messages: [AccountPageMessage.ClickedTab({ tab: "billing" })] }
  }),
  { wrap: InSession }
)
```

The case's `model` and `messages` apply to the case's component, not to the wrapper. `Case.model` only applies to a root, so thecasebook starts the nested component from its Model by hydrating the wrapper with a per-path state. `docs/spike-nested-model.md` explains how, what else was tried, and a draft upstream issue that would make this simpler.

### Components driven by effect-machine

When the Model is an effect-machine snapshot, pass the machine from `thecasebook/machine` (a separate entry, so apps without effect-machine never load it):

```ts
import { ThecasebookMachine } from "thecasebook/machine"

export const SearchPanelCases = Thecasebook.meta(Case.make(SearchPanel, { ... }), {
  machine: ThecasebookMachine.describe(searchMachine)
})
```

If the Model holds the snapshot in a field, pass `ThecasebookMachine.describe(machine, { snapshot: (model) => model.machine })`.

## The gallery

- Sidebar: cases grouped by `group` and component. `/` focuses the search. Up and Down move through the list from the search field or the list.
- Case chips above the stage switch between a component's cases.
- Stage: the iframe has the device's real size, so media queries and breakpoints apply, and it is scaled with a CSS transform only. Devices: Desktop 1440x900, Laptop 1280x800, Tablet 820x1180, iPhone 16 Pro 402x874, iPhone SE 375x667, Pixel 8 412x915, and a custom size.
- Top bar: device, Fit or 100% zoom, the case theme, copy link, and the gallery's own theme (Auto follows the system).
- Controls tab: a form derived from the props Schema. Strings, numbers, booleans, literal unions, structs, optional keys and nullable values get their own inputs. Anything else is edited as JSON. The frame decodes every edit with the Schema and applies it with `root.setProps`. Reset restores the case's props. "Save as case" writes a `Case.make` entry for the current props and Model.
- Model tab: the live Model as a tree. Edit restarts the case from an edited Model, decoded with the Model Schema.
- Log tab: the frame's message log, newest first, filtered by instance. The slider and the rows show the page at an entry with `Controllable.pause` (a frozen copy, the live tree keeps running). Resume goes back to live. Replay remounts the case and sends the recorded DOM and dispatched messages again. Check replay runs `Story.fromLog` and reports "Reproduces" or the first divergence.
- Machine tab: the state chart with the active state lit. A transition whose event tag is also a payload-free message of the component sends that message.
- Problems tab: case files that failed to load, duplicate case names, mount failures, missing services and `Failed` log entries.

Every view has a URL: `/__thecasebook/#/SearchPanel/loading?theme=dark&device=iphone-16-pro&tab=log&at=4`.

## With Effect UI DevTools

thecasebook runs next to `DevToolsVite.plugin` in one Vite server. When the app's config has it, each gallery frame also sends its log and roots to DevTools, so the DevTools overlay in the frame and the DevTools MCP tools (`get_state`, `show_entry`, `dispatch` and the rest) work on the case. DevTools doesn't inspect the shell itself, and snapshot frames used by `render`, `shoot` and the MCP server hide the DevTools launcher, so screenshots are the same with or without it. Pass `devtools: false` to `thecasebook()` to keep frames out of DevTools.

## CLI

Run `thecasebook` in the app's folder. It starts the app's Vite dev server with the plugin (adding the plugin for that run if the config lacks it), on the first free port of 5316 to 5319, or uses a running server with `--url http://127.0.0.1:5173`.

```sh
thecasebook dev
thecasebook list [--json]
thecasebook render Button/disabled --theme dark --device iphone-se --out button.png --json
thecasebook render SearchPanel/results --at 2
thecasebook render ProfileForm/filled --send '[{"_tag":"UpdatedNote","note":"Hi"},{"_tag":"ClickedSubmit"}]'
thecasebook shoot --out .thecasebook/shots --diff baseline --tolerance 0.001 --only "Button/*" --themes light,dark --devices desktop,iphone-16-pro
thecasebook shoot --diff baseline --update
thecasebook mcp
```

- `dev` serves the gallery without editing the app's Vite config, until Ctrl-C.
- `render` loads the frame page headless at the device size, waits for its ready marker and saves a PNG. With `--json` it prints the Model, props, problems and the tail of the log. `--at <seq>` paints the page as it was at a log entry (the numbers in the Log tab or the JSON log). `--send <json>` sends messages to the component after it mounts, decoded with its message Schema, and waits for the log to go quiet. It exits 1 for an unknown case, a timeout or a refused message.
- `shoot` renders every case x theme x device (default themes `light,dark`, devices `desktop,tablet,iphone-16-pro`) and writes `report.json` next to the PNGs. With `--diff` it compares each PNG with the baseline using pixelmatch, writes a `.diff.png` for each mismatch, and exits 1 on a mismatch or a missing baseline. `--update` writes the baseline instead. Shots use device pixel ratio 1, reduced motion, no animations, transitions or caret, and wait for fonts. Two pages render at once (`--concurrency`); 132 shots of the example take about 45 seconds.

## MCP

`thecasebook mcp` is an MCP server over stdio with five tools:

| Tool | Does |
| --- | --- |
| `list_cases` | every case, with its group, title and file |
| `render_case` | `{ id, theme?, device?, at? }`: a PNG of the case as image content, and the JSON report as text |
| `get_case_state` | `{ id, theme? }`: the Model, props, problems and log, without a screenshot |
| `send_messages` | `{ id, messages, theme?, device? }`: mounts the case, sends the messages to its component, and returns a PNG and the report with the Model they led to |
| `diff_case` | `{ id, theme?, device?, baseline?, tolerance? }`: compares a render with its baseline PNG (default folder `.thecasebook/baseline`, as written by `shoot --diff .thecasebook/baseline --update`) and returns the result, the PNG and a diff image on a mismatch |

Example `.mcp.json` in the app's folder:

```json
{
  "mcpServers": {
    "thecasebook": { "command": "npx", "args": ["thecasebook", "mcp"] }
  }
}
```

It starts the dev server and Chromium on the first call and stops both when the client disconnects. Chromium is `$CHROMIUM`, then `/usr/bin/chromium`, then Playwright's own.

## Docs site

`apps/docs` is the documentation site, published at thecasebook.dev with GitHub Pages. It is plain HTML pages with a CSS-only look, plus the real gallery embedded in an iframe. The playground runs four `@effect/ui-kit` components (Button, Input, Checkbox, Dialog) from `apps/docs/playground`, using thecasebook's own shell and frame entries built as static pages. A static host has no rewrites, so the build writes a frame page for every case.

```sh
pnpm docs:dev       # dev server on port 5340
pnpm docs:build     # static site in apps/docs/dist, with CNAME
pnpm docs:preview   # serves apps/docs/dist like GitHub Pages does
```

`.github/workflows/pages.yml` builds the site and deploys it on every push to main. In the repository settings, Pages needs its source set to GitHub Actions.

## Development

```sh
pnpm install
pnpm typecheck          # tsc --noEmit in both packages
pnpm test               # vitest: Schema to controls, discovery, URL parsing, snippets
pnpm check:isolation    # the plugin doesn't change the host app or its build
pnpm check:browser      # drives the gallery in Chromium, screenshots in .shots/
pnpm check:shoot        # shoot --diff passes twice, then fails after a CSS change
pnpm check:cli          # list, render (--at, --send), exit codes, dev
pnpm check:mcp          # an MCP client calls every tool, render_case returns a PNG
pnpm check:devtools     # thecasebook next to Effect UI DevTools in one Vite server
pnpm build              # compile packages/casebook to dist
pnpm check:pack         # pack thecasebook, install the tarball in a copy of the example, run it
pnpm -C examples/host-app dev   # the example app on port 5310, gallery at /__thecasebook/
```

In this workspace the package's `exports` point at its TypeScript source, which Vite compiles and Node runs with its built-in type stripping, so edits need no build step. `pnpm build` compiles it to `packages/casebook/dist` with `tsc`, and `pnpm pack` (through `publishConfig`) ships a package whose `exports` and `thecasebook` bin point at that compiled JavaScript. `pnpm check:pack` checks the packed tarball in a copy of the example app.

## Versions

This repo tracks the newest Effect UI snapshot, which is younger than the usual 7 day package age rule, so `pnpm-workspace.yaml` sets `minimumReleaseAge: 0` for this repo only.

| Package | Version |
| --- | --- |
| `@effect/ui`, `@effect/ui-kit`, `@effect/ui-devtools` | pkg.pr.new snapshot `d795fa2` (Effect-TS/ui main, commit d795fa22c9a2dcf8ac1ca0717adb3873afc29f07, committed 2026-11-27 19:25 UTC) |
| `effect` | 4.1.7 |
| `@typeonce/effect-machine` | 0.47.1 |
| `vite` | 8.4.0 |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5 |
| `typescript` | 6.0.2 |
| `vitest` | 5.1.2 |
| `playwright` | 1.65.1 (with /usr/bin/chromium) |
| `pixelmatch` | 8.0.0 |
| `pngjs` | 7.0.0 |
| `@modelcontextprotocol/sdk` | 1.32.2 |
| `zod` | 4.6.7 |
| Node, pnpm | 24.13.0, 12.14.0 |

`@effect/platform-node` 4.1.7 is installed in the example app for `DevToolsVite.plugin` (used by `pnpm check:devtools`). `@effect/platform-browser` is not needed. `@effect/ui-devtools` is an optional peer of `thecasebook`: the frame imports the app's copy only when the app runs `DevToolsVite.plugin`.
