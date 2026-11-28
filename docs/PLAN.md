# Effect UI gallery: scoping plan

Written Fri Nov 27, 2026 (ET). Scoping only. Nothing has been built yet, and no repo exists at the time of writing.

## 1. Names and pitch

Name ideas:

1. **thecasebook.** Effect UI's own unit for "one state of a component" is now called a `Case`. A thecasebook is a collection of cases. It reads well as a CLI (`thecasebook dev`, `thecasebook shoot`).
2. **Effect Stage.** Plain and descriptive. Weaker as a package name.
3. **Lightbox.** A place where you look at one thing under good light. It is already a common UI term, so it is harder to search for.

Recommendation: thecasebook.

Pitch: thecasebook is a component gallery for Effect UI apps. It lists every case an app defines, renders each one live in a real browser frame at a real device size, in light or dark, and shows what Storybook can't: the component's Model, its message log with step and replay, and, for components driven by effect-machine, the state chart with the current state lit up. The same cases run in tests, so the gallery stays current on its own. A CLI and an MCP server let coding agents render any case at any size and theme and get a screenshot back, and the same command runs visual regression in CI.

## 2. Is this new ground?

Partly. Effect UI moved fast this week, and part of this now exists upstream.

What exists today (checked against github.com/Effect-TS/ui main at d795fa2, Nov 27 2:25 PM ET):

- **`Case` and `BrowserCase` (`@effect/ui/testing`, `@effect/ui/html/testing`).** Added in PR #459, merged Nov 27 about 12:33 AM ET. A `Case` is one state of a component written as data: props, an optional starting Model, messages to send after mount, and a Layer of stubs. The same case runs in a test (`Play.fromCase`, `HtmlPlay.fromCase`) and in a real page (`BrowserCase.mount`). This is the "shared fixture" idea, already built.
- **A bare workbench page in `@effect/ui-devtools`.** `DevToolsVite.plugin({ workbench: { cases: "/src/**/*.cases.ts", setup: "/src/styles.css" } })` serves `/__workbench/`. It is about 90 lines: an unstyled list of case names, and `/__workbench/<Component>/<key>` mounts one case full-page. `?bare` hides the devtools overlay. It sets `data-workbench-ready` once mounted. No sidebar, no frames, no theme switch, no panels, no screenshots.
- **`@effect/ui-devtools`.** An in-page overlay with the message log timeline, instance tree, Model diffs, element Pick and Time travel (paints the page at any earlier entry). An MCP server on `127.0.0.1:4774/mcp` with 16 tools: `list_sessions`, `list_instances`, `list_entries`, `get_state`, `diff_state`, `show_entry`, `dispatch`, `find_instances` and more. It has no screenshot tool and no notion of a gallery.
- **effectcn.com.** A shadcn-style site of styled Effect UI components with copyable code and API tables. It is docs, not a tool you point at your app.
- **No Storybook renderer for Effect UI.** I found none on GitHub, npm or the web. Storybook could host it: a custom renderer only needs `renderToCanvas(context, element)` that mounts and returns a teardown, and `BrowserCase.mount` would fit. But Storybook would see Effect UI as an opaque blob. It can't show the Model, the log, time travel or machine state, its args model doesn't match Schema props, and it adds a large React-based toolchain to an app that has no React. Storybook's strengths (args controls, addons, docs pages) matter less here than the Effect-specific panels.

What doesn't exist anywhere: a browsable catalog with device frames and themes, a Model and message log panel tied to a case, an effect-machine state panel, headless screenshots of every case, visual regression, and an agent tool that returns a picture of a case. That is the project.

A host app pinned to `@effect/ui` and `ui-kit` at pkg.pr.new 87a704b (Nov 26, 6:40 AM ET) is 106 commits behind main and predates `Case`, `BrowserCase` and the workbench. `@effect/ui-devtools` is not in that snapshot. Snapshots for all three packages at d795fa2 are live on pkg.pr.new (checked: HTTP 200).

Why a separate project:

- It serves any Effect UI app, not just one product.
- It depends on fast-moving snapshot APIs. Keeping it out of a product repo means a breaking upstream change can't break that product's build.
- It needs its own example app and its own tests, which don't belong in a product repo.

Design rule that follows from the upstream work: build on `Case`, `BrowserCase`, `Controllables` and the devtools MCP. Don't invent a parallel entry format. thecasebook adds the shell, frames, panels, screenshots and agent tools around them. If upstream grows its workbench, thecasebook should lose as little as possible.

## 3. What Story, Scene and the rest really do

Read from an Effect UI snapshot at 87a704b (before `Case`) and from upstream main.

- **`Story.make(component, props)`** drives `update` with messages and asserts on the Model. Pure: no runtime, no Layers, no host and no view. Commands stay pending as data until a step resolves them (`.resolve(SaveTodo, msg)`). Query results are given with `.loaded("name", value)` and shared state with `.shared(Owner, value)`. A Model can be set with `given`. It never renders, so it can't be shown in a gallery.
- **`Scene.make` / `HtmlScene.make`** render the view to an in-memory tree (TestHost nodes, not DOM) and drive it only through the handlers the view set. Assertions use locators. Children are leaves: `childEmit` stands in for what a child emits. Slots are passed with `{ slots: (h) => ... }`. Still pure, no DOM and not interactive, so it can't be shown in a gallery either.
- **`Story.parts(headless, { model, props })`** returns the parts a headless component hands its consumer for a given Model and props. Useful for showing a ui-kit component's parts at a chosen state.
- **`Story.fromLog(component, entries)`** re-runs a recorded `MessageLog` (live entries or Wire frames) purely, starting from the first `Mounted` or `Update` entry. It returns the Model, props and query results it reached, and the first message whose recomputed result differs from the recorded one. Commands are compared, never run. In a gallery this is a "does this recorded session still reproduce" check, not a renderer.
- **Real DOM:** `BrowserHost.mount` / `mountEffect` mount a component with props and run `init`. There is no "start from this Model" option in 87a704b.
- **Frozen state in real DOM (87a704b and later):** `BrowserHost.Controllables` is a public service. A tool provides it, and every mounted root registers a `Controllable` with `pause(state)`, which paints an inert copy of the tree where each instance takes the Model, props and query results `state(path)` returns, and `resume`. The copy runs no Commands, Subscriptions or queries. `ControlledInstance.dispatch(message)` sends a message to any mounted instance. This is what DevTools time travel uses, and it works for nested instances, not just the root.
- **Live from a Model (main only):** `Case` plus `BrowserCase.mount` start the root from `model`, send `messages`, and provide `layer`. The starting Model applies to the root instance only (`caseRun.session` checks `inst.parent === undefined`).
- **Stubbing in a real mount:** Commands and queries are stubbed with Layers (`SaveTodo.toLayer(() => Effect.never)`, `Notes.layerMemory([...])`) passed as the case's `layer`. Shared state (`SessionProvider`, `OverlayProvider`) needs the owner component mounted above the reader. Without it, a required read fails at mount. Slots need a parent that passes content. So pages need a wrapper component, the Effect UI version of native-surface's `wrapper.tsx`.

Consequence: thecasebook renders with `BrowserCase.mount` (live) and `Controllables.pause` (frozen or stepped). Story and Scene stay test tools. Cases are the bridge between tests and the gallery.

## 4. How existing tests relate to cases

Existing Story and Scene tests are imperative step chains on a pure cursor, with Commands resolved by hand inline. There is no data to lift out into gallery entries. What does work:

1. **Cases are the shared unit from now on.** A `Foo.cases.ts` next to `Foo.ts` defines the named states. Tests start from them with `HtmlPlay.fromCase(FooCases.x)`. The gallery shows the same objects.
2. **Machine snapshots already computed in tests** can be a case's `model`, so a test and a case can share one `states.ts` helper per component.
3. **Free smoke tests.** One generic test mounts every case with `HtmlPlay.fromCase` on `TestHost` and fails on `TestHost.problems`. Every gallery entry becomes a test with no extra writing.
4. **Auto cases from machines (later).** For a component whose Model is a machine snapshot, enumerate reachable states (the same exploration `MachineTest.check` does) and offer one chip per state.

Don't rewrite existing Story and Scene calls. Add cases for the components worth looking at, and let new tests start from cases.

A theme adapter only has to toggle `.dark` on the frame's `<html>` when the host app uses that convention. Pages that read shared state need a wrapper that mounts the owner providers with fake values.

## 5. native-surface playground concepts

From the native-surface playground (device frames, shoot, a design plane, and related tools). An agent command that switches what's on screen is the same idea from the agent side.

| Concept | What it is there | In thecasebook |
| --- | --- | --- |
| Device frames | True logical sizes (iPhone 16 Pro 402x874, Pro Max, 16/15, SE, Pixel 8, Square), safe-area insets, display radius, OS chrome, scaled only with a CSS transform | Carry over. The frame is an iframe sized to the device, so Tailwind breakpoints and media queries fire for real. Add desktop sizes (1440, 1280) and tablet. Safe-area insets become CSS variables. OS chrome is cosmetic |
| Light/dark | Toggle, readable by stories, picks a story's dark chip | Carry over. Adapter toggles `.dark` (configurable) in the frame |
| State picker chips | One chip per story, applies its args | Carry over. One chip per case, plus machine-state chips later |
| Props controls | Inferred from runtime values, `argTypes` overrides | Adapt. Derive the form from the props Schema instead. Later milestone |
| Event log | Function args wrapped so calls land in a log | Adapt. Effect UI already logs everything: show the `MessageLog` for the frame, with emitted events and Commands |
| Usage / Source / Console drawer | Read-only source via `?raw` glob | Carry over, later |
| URL-addressable state | `#/story/<group>--<story>` | Carry over and extend: case, theme, device and log position in the URL |
| CLI in host app + discovery | `npx native-surface playground`, `--stories`, config file, falls back to `.storybook/main` globs | Carry over as `thecasebook dev` plus a Vite plugin. Default glob `src/**/*.cases.ts` (same as upstream) |
| `shoot` | Headless Chromium, every story, fixed viewport, dpr 1, `report.json`, `--diff`, `--update`, `--tolerance` | Carry over almost as is. DOM rendering needs fonts loaded and animations disabled for stable shots |
| Import audit "not bridged yet" | Unresolvable native imports become a Proxy that throws on use, shown as an amber boundary | RN-specific. The Effect version is a "needs a stub" boundary that names the missing service, which Effect reports at mount |
| Design plane | `/plane`: pan/zoom canvas of mocked routes, `wrapper.tsx` fakes providers, shift-click a `testID` to jump | Carry over later. A pan/zoom board of many cases or routes side by side. The wrapper idea is needed in the MVP for providers |
| Exploded view | Only a scroll-driven marketing animation in `examples/site`, not a playground feature | Adapt later. Lift each component instance's box into a 3D layer using `BrowserHost.instancesAt` |
| e2e adapter | TesterArmy e2e engine and browser bridge for canvas surfaces, `toHaveScreenshot` | Mostly not needed. DOM apps can use Playwright directly. Maybe a thin adapter later |
| Visual tests | Built on `shoot --diff` | Carry over |

RN-specific and not carried: Yoga and Skia canvas rendering, the custom React reconciler, Metro-style resolution and aliases, the reanimated Babel plugin, `Platform.OS` switching, WebGL context reuse and `renderSurface`, compat shims, `useSurfaceInsets`. Note that upstream also just added `@effect/ui-native` (a React Native Fabric host). Native frames could come back later through it, but that is out of scope.

## 6. Architecture

### Packages (one pnpm monorepo)

- **`thecasebook`** (library apps import, small):
  - Re-exports `Case.make`. No new entry format.
  - `Thecasebook.meta(cases, { title?, group?, machine?, wrap?, frames?, themes? })`: optional metadata attached to a `Case.make` record. `machine` is the effect-machine definition behind the Model. `wrap` names a wrapper.
  - `Thecasebook.wrapper(...)`: defines a wrapper component that mounts providers (fake session, overlay owner) around the case. This is the Effect UI version of `wrapper.tsx`.
  - `Thecasebook.machineCases(component, kit, options)` (later): one case per reachable machine state.
- **`@thecasebook/vite`**: Vite plugin for the consumer app. Serves the shell at `/__thecasebook/` and the frame page at `/__thecasebook/frame/<Component>/<key>`. Globs case modules with `import.meta.glob`, imports `setup` modules (the app's CSS), adds HMR. Reuses the consumer's Vite config, Tailwind and aliases, because it runs inside the consumer's dev server. Coexists with `DevToolsVite.plugin`.
- **`@thecasebook/shell`**: the gallery UI, written in Effect UI itself, styled with Tailwind, shipped prebuilt. Sidebar with search and keyboard nav, case chips, frame stage, panels.
- **`@thecasebook/cli`**: `thecasebook dev` (starts the consumer's Vite with the plugin if it isn't configured), `thecasebook list`, `thecasebook render`, `thecasebook shoot`, `thecasebook mcp`.
- **`examples/basic`**: a small Effect UI app with a counter, a ui-kit Select, a form, and one effect-machine page with a fake session provider. This is the test bed and the docs.

### How a case is mounted

- The shell never mounts app code itself. It renders an `<iframe src="/__thecasebook/frame/<name>?theme=dark&w=402&h=874">`. The frame page imports setup CSS and the case modules, finds the case and mounts it.
- **Live mode** (default): `BrowserCase.mount(case, container)` inside the wrapper if one is set, under a Layer that provides a `MessageLog.memory` and a `Controllables` registry owned by the frame. Clicks and typing work for real. Commands hit the case's stub Layers.
- **Frozen mode**: `Controllable.pause(state)` paints an inert copy at a chosen state. Used for log stepping and for "show this exact Model" when the state belongs to a nested instance.
- The frame posts a ready signal (`data-thecasebook-ready`, like upstream's `data-workbench-ready`) after the DOM commit and after fonts load. Screenshots wait on it.
- The frame talks to the shell over `postMessage`: log entries (Wire frames), current Model per instance, ready and errors. The shell sends: set theme, step to entry, resume, dispatch message.

### Panels

- **Model:** the live Model of the case root (and selected instance), as a tree, with changed fields marked. Same diff idea as DevTools.
- **Message log:** the frame's log, newest first. A slider steps through it using `pause` (frozen paint at that entry), and Resume returns to live. "Replay" remounts the case and resends its messages. "Check replay" runs `Story.fromLog` on the recorded entries and reports the first divergence, if any. "Save as case" copies a `Case` snippet with the current Model or the message list, for pasting into `*.cases.ts`.
- **Machine:** when `meta.machine` is set, draw the chart from `Machine.transitionDefinitions` and `initialDefinition`, and light the active states from `Machine.configuration(machine, model)`. Show each outgoing transition's event. In the MVP this panel is read-only. Later, clicking a transition dispatches the component message with the same tag when one exists (when the component message and the machine event share a tag).
- **Environment:** theme (light, dark), device (desktop 1440, laptop 1280, tablet 820, iPhone 16 Pro, iPhone SE, Pixel 8, custom WxH), zoom to fit.
- **Problems:** mount failures, missing services, `Failed` log entries, and Commands still running.

### URL

`/__thecasebook/#/SearchPanel/loading?theme=dark&device=iphone-16-pro&at=12`

Every view is a link. The frame URL on its own is what `render` and `shoot` load.

### Running against a consumer app

Add `@thecasebook/vite` to the app's `vite.config.ts` (dev only), or run `thecasebook dev` in the app folder, which adds the plugin for that run without editing config. The app keeps its own `@effect/ui` snapshot. thecasebook declares `@effect/ui` and `@effect/ui-devtools` as peer dependencies and checks at startup that the app's snapshot has `Case` and `BrowserCase`. If not, it says which snapshot it needs.

## 7. Visual regression and agents

- **`thecasebook shoot`**: launches headless Chromium with Playwright, loads every case x theme x device frame URL, waits for ready, captures PNGs to `.thecasebook/shots/<case>--<theme>--<device>.png` and writes `report.json` with status per shot (ok, error, timeout, problems). `--diff <dir>` compares with pixelmatch and exits 1 on any change over `--tolerance`. `--update` writes the baseline. `--only <glob>` limits the run. Pinned dpr 1, animations and caret off, fonts awaited.
- **`thecasebook render <case> [--theme dark] [--device iphone-16-pro] [--at <entry>] [--out file.png] [--json]`**: one shot plus a JSON report with the Model, the log tail and any problems. This is the command an agent runs after editing a component.
- **`thecasebook mcp`**: an MCP server over stdio or HTTP with `list_cases`, `render_case` (returns the PNG and the JSON report), `get_case_state`, `send_messages` (mount a case, send messages, render the result), and `diff_case` (against the baseline). For deeper inspection of a running frame, agents can also use the upstream devtools MCP (`get_state`, `dispatch`, `show_entry`), since every frame is a normal `BrowserHost` mount.
- **Agent loop:** an agent edits `Button.ts`, runs `thecasebook render Button/disabled --device iphone-se --theme dark`, looks at the PNG, fixes, and re-runs. CI runs `thecasebook shoot --diff`.

## 8. Milestones

### MVP (about 4 to 5 days of agent work)

1. **Day 1, scaffold and spike.** New repo. pnpm workspace, Vite 7, effect 4.1.4, `@effect/ui`, `ui-kit` and `ui-devtools` pinned to one recent snapshot. `examples/basic` with four components, one of them machine-driven with a provider. Spike the two unknowns: a wrapper with shared-state owners around a case, and starting a nested component from a Model inside a wrapper.
2. **Day 2, plugin and frame.** `@thecasebook/vite`, case discovery, frame page, live mount, ready signal, theme adapter, device sizes, URL state.
3. **Day 3, shell.** Sidebar, search, chips, frame stage with zoom, Environment panel, Problems panel, Model panel.
4. **Day 4, log and machine.** Message log with step (pause), Resume, Replay, Check replay, Save as case. Read-only machine panel.
5. **Day 5, CLI and agents.** `list`, `render`, `shoot` with `--diff` and `--update`, and `thecasebook mcp` with `list_cases` and `render_case`. README.

Done when: the example app shows every case in light and dark at three sizes, `shoot --diff` is green twice in a row and red after a deliberate style change, and an agent can call `render_case` and get a PNG.

### Later

- Props controls generated from the props Schema.
- Clickable machine transitions, and auto cases per machine state.
- Design plane: a pan/zoom board of many cases or routes.
- Exploded view using the instance tree.
- Source and usage drawer.
- Accessibility checks per case (axe) in `shoot`.
- Publish as a package once Effect UI is on npm.

## 9. Risks and unknowns

- **API churn.** Effect UI is snapshot-only and marked experimental. `Case`, `BrowserCase` and the workbench are one day old. thecasebook pins one snapshot and has a CI job against upstream main to catch breaks early. Keeping thecasebook thin over public APIs limits the damage.
- **Upstream overlap.** Effect-TS may grow its workbench into a fuller gallery. thecasebook's own value is frames, themes, panels, screenshots and the agent tools. If upstream adds those, thecasebook should shrink or turn into upstream pull requests.
- **Nested starting Model.** `Case.model` only applies to the root. A page inside a provider wrapper is not the root, so it can't start from a Model live. Options: frozen paint with `Controllables.pause` (works today), a thecasebook-owned wrapper that is the page itself with owners injected another way, or an upstream change so a case can set models by path or declare shared owner values. The Day 1 spike decides.
- **Screenshot stability.** Fonts, animations, view transitions and chessground canvases can make shots flaky. Mitigation: ready signal after fonts, reduced motion, a per-case `settle` hook, tolerance.
- **Two plugins in one Vite server.** thecasebook and `DevToolsVite` both add middleware and HMR hooks. Needs a check that they coexist.

## 10. Design decisions

1. **Build on upstream `Case` and devtools, or ship a separate entry format on an older snapshot?**
   Recommendation: build on upstream. A host app on an older snapshot waits for an upgrade, but this avoids a format that upstream has already replaced.
2. **What is the shell written in?**
   Recommendation: Effect UI itself, with the layout and look of the native-surface playground but none of its React code. It dogfoods the framework and keeps React out of Effect UI apps.
3. **Where does it live?**
   Recommendation: a new standalone repo.
4. **Should we ask upstream for per-path models in `Case` (or a provider hook)?**
   Recommendation: run the Day 1 spike first. If the workaround is ugly, draft an issue for Effect-TS/ui. Nothing gets posted without an explicit OK.
