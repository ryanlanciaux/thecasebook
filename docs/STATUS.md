# Status

Last updated: Fri Nov 27, 2026, after the polish pass.

## Phase 0: spike (done)

- pnpm workspace with `packages/casebook` and `examples/host-app`.
- Example host app: Effect UI + Tailwind 4, two routes (`/`, `/account`), light and dark themes on `.dark`. Components with cases: Button (variants, disabled), ThemeSelect (ui-kit `Select`), ProfileForm (string, number, boolean, literal union, struct, optional, nullable and array props), SearchPanel (Model is an effect-machine snapshot), AccountPage (reads `SessionProvider` shared state).
- Spike: `docs/spike-nested-model.md`. A nested component starts live from a Model when thecasebook hydrates the wrapper into an empty container with a per-path state (route 3e). Frozen paint with `Controllable.pause` and live dispatch to nested instances also work.

## Phase 1: first milestone (done)

- `thecasebook/vite`: serve-only plugin. Shell at `/__thecasebook/`, frame at `/__thecasebook/frame/<Component>/<key>`. Discovers cases with `import.meta.glob` (default `/src/**/*.cases.ts`), imports `setup` only in the frame page.
- Frame: mounts with `BrowserCase.mount`, or with the spike's wrapper route when `meta.wrap` is set. Theme adapter (default `dark` class on `<html>`, configurable). Ready marker `data-thecasebook-ready` after the commit, `document.fonts.ready` and two frames.
- Shell in Effect UI: sidebar with search (`/` focuses it), groups and Up/Down keys; case chips; stage with the iframe at the device's true size scaled with a CSS transform; top bar with device picker (7 sizes plus custom WxH), case theme toggle, Fit/100% zoom, copy link, shell theme (system, dark, light); right panel tabs.
- URL state in the hash: `#/<Component>/<key>?theme=dark&device=iphone-16-pro&tab=model`.
- Controls tab: derived from the props Schema AST (text, number, switch, select, nested struct, optional and nullable, JSON fallback decoded with the Schema in the frame). Edits apply live with `root.setProps`. Model tab: live JSON tree and an edit mode that restarts the case from a Model decoded with the Model Schema. Reset. Save as case.
- postMessage protocol checked with Schema on both sides (`src/protocol.ts`).

Verified with (all passing):

- `pnpm typecheck`: `tsc --noEmit` in both packages, no errors.
- `pnpm test`: 4 files, 19 tests (Schema to controls, discovery, URL parsing, snippet codegen).
- `pnpm check:isolation` (17 checks): host `/` and `/account` have the same DOM and 0 different pixels with and without the plugin; no host CSS in the shell page; no shell CSS in the host pages or the frame; `vite build` output is byte for byte the same with and without the plugin and contains no thecasebook code.
- `pnpm check:browser`: Chromium checks for search, keyboard, chips, theme, device size, reload, shared link, every control kind, JSON validation, save as case, reset, Model tab follow, edit and reject, and the wrapped case. Screenshots: `.shots/gallery-desktop-light.png`, `gallery-desktop-dark.png`, `gallery-phone-frame.png`, `gallery-controls-tab.png`, `gallery-model-tab.png`.

## Phase 2 (done)

- Log tab: the frame records a `MessageLog` memory for its mount and streams rows (with the Wire frame of each entry) to the shell. Newest first, filter by instance. A slider and a click on a row step through `Update` and `Mounted` entries with `Controllable.pause` on the frame's own `Controllables` (frozen paint, the live tree keeps running hidden), and the paused entry goes in the URL (`at=`). Resume returns to live. Replay remounts the case and sends the recorded DOM and dispatched messages again. Check replay runs `Story.fromLog` for the case component's path and reports "Reproduces" or the first divergence.
- Machine tab: when `meta.machine` is set (`ThecasebookMachine.describe(machine)` from `thecasebook/machine`), draws the chart from `Machine.stateNodes`, `Machine.transitionDefinitions` and `Machine.initialDefinition`, lights the active states from `Machine.configuration` of the live Model, and highlights the transitions out of them. A transition whose event tag is also a payload-free message of the component, and which `Machine.enabled` allows now, sends that message to the case component.
- Problems tab and stage banner: case module load failures, duplicate case names, mount failures, missing services (`Service not found`) and `Failed` log entries.
- Example additions: `Faulty` (fails in its view) and `SearchPanel/missingService` (no `RunSearch` Layer) under "Problems demo". The search machine's events now share their tags with `SearchPanel`'s messages.

Verified with (all passing):

- `pnpm typecheck`, `pnpm test` (19 tests), `pnpm check:isolation` (17 checks).
- `pnpm check:browser`: 49 checks, now including log order, streaming, instance filter, slider pause (frozen copy at the first entry, live tree hidden), resume, check replay ("Reproduces."), replay, machine chart active state and transition dispatch, Failed and missing service problems. New screenshots: `.shots/gallery-log-tab.png`, `gallery-machine-tab.png`, `gallery-problems-tab.png`.

## Phase 3 (done)

- `thecasebook` CLI (`packages/casebook/src/cli`), run in the app's folder. It starts the app's Vite dev server programmatically (first free port of 5316 to 5319, plugin added for the run if the config lacks it) or uses `--url`, and drives /usr/bin/chromium through the `playwright` library.
  - `thecasebook list [--json]`.
  - `thecasebook render <Component/key> [--theme] [--device id|WxH] [--out] [--json]`: PNG at the device size, JSON with the Model, props, problems and log tail. Exits 1 for an unknown case or a timeout.
  - `thecasebook shoot [--out] [--diff] [--update] [--tolerance] [--only] [--themes] [--devices] [--concurrency]`: every case x theme x device, `report.json`, pixelmatch diff with `.diff.png` files, exit 1 on a mismatch, a missing baseline, an error or a timeout unless `--update`. dpr 1, reduced motion, animations, transitions and caret off (`?snapshot=1` frame style), fonts awaited. Two pages render at once, each reused per theme and device: 132 shots take about 44 s.
  - `thecasebook mcp`: MCP server over stdio (official SDK) with `list_cases`, `render_case` (PNG as image content plus the JSON report) and `get_case_state`.

Verified with (all passing):

- `pnpm typecheck`: no errors.
- `pnpm test`: 5 files, 22 tests (adds glob matching, shot names and pixel comparison).
- `pnpm check:shoot`: `shoot --update` (132 shots), then `shoot --diff` twice with 0 mismatches (120 ok, 12 with problems, which are the intentional "Problems demo" cases), then 6 mismatches with diff images after changing `--primary` in `src/styles.css` (light theme primary and disabled buttons), a missing baseline fails, and the CSS is restored.
- `pnpm check:mcp`: an MCP client lists the 3 tools, gets 22 cases, gets a 375x667 PNG from `render_case` for `Button/disabled` in dark on iPhone SE with its report, gets the Model and log from `get_case_state`, and gets an error for an unknown case.
- `pnpm check:browser` (49 checks) and `pnpm check:isolation` (17 checks) run again after the Phase 3 changes.

## After Phase 3: Effect UI DevTools next to thecasebook (done)

- When the app's Vite config has `DevToolsVite.plugin`, each gallery frame builds `DevTools.layer()` once and sends its log entries and roots to DevTools as well as to thecasebook. The DevTools overlay in the frame and the DevTools MCP server (`list_sessions`, `get_state`, `show_entry`, `dispatch`) see the case. Plugin option `devtools: false` turns this off.
- The shell mounts with its own disabled log and control registry, so DevTools doesn't inspect the gallery itself, and the shell hides the launcher DevTools adds to every page.
- Snapshot frames (`render`, `shoot`, MCP) hide the launcher and skip DevTools.
- Test config: `examples/host-app/vite.devtools.config.ts` (DevTools server on 5319). Adds `@effect/platform-node` 4.1.7 to the example app and `@effect/ui-devtools` as an optional peer of `thecasebook`.

Verified with `pnpm check:devtools` (11 checks, passing): DevTools starts on 5319, the launcher is hidden in the shell and shown in the frame, DevTools holds the frame's session and its `/SearchPanel` instances and not the shell's, the Log tab still pauses the frame, a snapshot with DevTools on has 0 pixels different from one without, and the upstream `/__workbench/` page still works. `pnpm check:browser` (49) and `pnpm check:isolation` (17) pass again after the change.

## After Phase 3: more CLI and MCP (done)

- `thecasebook dev`: serves the gallery from the app's folder, adding the plugin for the run when the config lacks it, until Ctrl-C.
- `thecasebook render --at <seq>`: the frame reads `at` from its URL and pauses at that entry with `Controllable.pause` before it sets its ready marker.
- `thecasebook render --send <json>`: the frame exposes `window.__thecasebookControl.send`, which decodes messages with the component's message Schema, dispatches them to the case component and waits for the log to go quiet.
- MCP: `render_case` takes `at`, and two new tools, `send_messages` and `diff_case`.

Verified with:

- `pnpm check:cli` (11 checks, passing): `list --json` (22 cases), `render --json` at a custom size, `render --at 2`, `render --send`, exit 1 for an unknown case, a refused message, an unknown device and an unknown command, and `dev` serving the gallery and exiting 0 on SIGINT.
- `pnpm check:mcp` (13 checks, passing): the 5 tools, `render_case` with `at` differs from the live render, `send_messages` reaches `Ready` with "mcp guide", refuses an unknown tag, and `diff_case` reports a missing baseline, a match and a mismatch with a diff image.

## Polish pass (done)

- Gallery screenshots are taken at a 1600x1000 viewport with device pixel ratio 2 (3200x2000 PNGs). The checks themselves are unchanged.
- Machine chart (`src/shell/chartLayout.ts`, no dependencies): states in layers from left to right by distance from the initial state (Idle, then Loading, then Ready and Failed), every edge end on its own port, edges between neighbouring layers as curves with the two directions kept apart, edges that skip a layer routed around the top or bottom in lanes, and event names on hover. A unit test samples every edge and checks that no two edges cross or touch on the example's machine (and that the check catches a crossing).
- Sidebar: a component shows once. Discovery gives every case of a component the group and title of its first case record that sets them. `SearchPanel/missingService` moved into `SearchPanel.cases.ts` (Search group).
- Visual: cases are centered in the frame by default (`layout: "centered"`; `padded` and `fullscreen` remain). The top bar's case theme toggle reads "Case: Light" or "Case: Dark", and the gallery theme is a segmented Auto / Light / Dark control.

Final verification, run one at a time from a clean state (`.shots`, Vite's dependency cache and build output removed first), on Nov 27, 2026:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | exit 0, no errors in either package |
| `pnpm test` | exit 0, 6 files, 28 tests |
| `pnpm check:isolation` | exit 0, 17 of 17 (same DOM and 0 different pixels on `/` and `/account`, build output byte for byte the same) |
| `pnpm check:browser` | exit 0, 50 of 50 at that commit (adds "a component shows once in the sidebar"), 8 screenshots at 3200x2000 |
| `pnpm check:shoot` | exit 0, 9 of 9: `--update` 132 shots in 28.3 s, `--diff` 0 mismatches in 41.6 s and 42.8 s (120 ok, 12 intended problem cases), 6 mismatches after the CSS change, missing baseline fails, CSS restored |
| `pnpm check:mcp` | exit 0, 13 of 13 |
| `pnpm check:cli` | exit 0, 11 of 11 |
| `pnpm check:devtools` | exit 0, 11 of 11 |

After the runs no thecasebook server, Vite server or browser was left running and no port in 5310 to 5319 was in use.

## Build and pack (done)

- `pnpm build` compiles `packages/casebook` with `tsc -p tsconfig.build.json` to `dist` (JavaScript, declarations and source maps, relative imports rewritten to `.js`) and copies `shell.css`.
- `publishConfig` in `packages/casebook/package.json` points the packed `exports` and the `thecasebook` bin at `dist`. In the workspace they keep pointing at `src`, so development needs no build step. The tarball ships `dist`, `src` and a short README.
- `pnpm check:pack`: builds and packs; the packed exports point at compiled files that exist, the bin is `dist/cli/bin.js` with its shebang, compiled modules import `.js`; in a temporary copy of the example app with the tarball installed (other dependencies linked from the example app, no network), `thecasebook list` prints 22 cases, `thecasebook render SearchPanel/results` reports the `Ready` Model and writes a 375x667 PNG, and the gallery in the copy's own Vite server mounts `AccountPage/confirmSignOut` from its Model, loading the compiled modules and nothing from the workspace source, with no page errors.

Correction: at commit 8c485ad this section said `check:pack` passed (13 checks). That was wrong. It passed once on my machine but fails most runs: re-running it from 8c485ad failed 2 of 3 times here, on "the gallery from the tarball mounts a wrapped case from its Model". It is fixed below.

## Fix: the gallery loaded every case twice (done)

- Cause: the shell's stage children had no keys. When the case list arrived from the frame, the chips row appeared in front of the canvas, and the renderer replaced the canvas instead of keeping it, which put a new `<iframe>` in the page, so every opened case loaded and mounted a second time. The shell also kept `data-ready="true"` from the first document while the second one mounted, so `check:pack`, which read that attribute, saw an empty frame whenever it checked before the second mount finished. Timing only decided which runs failed; the double load happened every time.
- Fix: every child of the stage has a key, so the iframe survives re-renders. The shell resets what it knows about the frame, `ready` included, when a frame document starts (its `Catalog` message) and when one unloads (a new `Unloading` message the frame sends on `pagehide`, for example on a Vite reload after an edit). `check:pack` now also waits on the frame document's own ready marker, as `check:browser` does.
- Regression checks: `check:pack` and `check:browser` count frame document loads when a gallery link opens and expect 1. With the old shell, protocol and frame source restored, `check:pack` fails with "the frame document loads once (2)".

Verified after the fix:

| Command | Result |
| --- | --- |
| `pnpm typecheck` | exit 0 |
| `pnpm test` | exit 0, 28 tests |
| `pnpm check:pack`, three runs in a row | exit 0 each, 14 of 14 each (then three more runs, 14 of 14 each) |
| `pnpm check:browser` | exit 0, 51 of 51 (adds "opening a link loads the frame document once (1)") |

## Screenshots

`.shots/gallery-desktop-light.png`, `gallery-desktop-dark.png`, `gallery-phone-frame.png`, `gallery-controls-tab.png`, `gallery-model-tab.png`, `gallery-log-tab.png`, `gallery-machine-tab.png`, `gallery-problems-tab.png`, 3200x2000 each (gitignored, written by `pnpm check:browser`).

## Remaining and known limits

- The package is built and packable but not published. Its peer `@effect/ui` is only on pkg.pr.new, not npm.
- The wrapper route to a nested Model depends on the undocumented per-path state format of hydration. See the draft upstream issue in `docs/spike-nested-model.md` (not posted).
- The machine chart draws the root's child states. Nested states show in the transition list but are not drawn.
- Auto cases per machine state, a design plane of many cases, an exploded view, a source drawer and accessibility checks are in the plan's "Later" list and not built.
- "Save as case" writes values that have no TypeScript literal form (class instances other than `Date`) as JSON with a comment.
- Copy link and the snippet copy use `navigator.clipboard`, which needs a focused page. On failure the shell says so and the snippet stays visible to copy by hand.
