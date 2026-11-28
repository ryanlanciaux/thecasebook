# Spike: starting a nested component from a Model

Run on Fri Nov 27, 2026 against `@effect/ui` at pkg.pr.new d795fa2 (upstream main, committed 2026-11-27 19:25 UTC), effect 4.1.7.

## Question

Can a case render a component that sits under provider (owner) components, such as a session provider whose shared state the component reads, and start that nested component live from a chosen Model?

`Case.model` applies only to the root. In `internal/caseRun.ts`, `session` returns the case's Model only when `inst.parent === undefined`, and every other instance starts from `init`.

## Setup

The code is in `examples/host-app/spike/nested-model.ts`. Run it with:

```sh
node scripts/spike.mjs
```

It starts the host app's Vite dev server on port 5312, opens `/spike/nested-model.html` in headless Chromium, runs each experiment in its own container and prints what it saw.

The components under test are from the example app:

- `SessionProvider` (`src/session/SessionProvider.ts`): an owner with `shares: { value: ({ model, props }) => ({ user }) }`. The user comes from its props.
- `AccountPage` (`src/pages/AccountPage.ts`): reads `SessionProvider` with `reads: { provider: SessionProvider }`. Its Model is `{ tab: "overview" | "billing" | "security", confirmingSignOut: boolean }`, and `init` gives `{ tab: props.initialTab ?? "overview", confirmingSignOut: false }`.

The target state is `{ tab: "billing", confirmingSignOut: true }`. A wrapper root, `AccountInSession`, mounts `SessionProvider` and renders `AccountPage` inside its view closure. The child's path is `/AccountInSession/SessionProvider[]/AccountPage[]`.

## Results

| # | Route | Live | Result |
| --- | --- | --- | --- |
| 1a | Wrapper as the case's root, `model` set on the case | yes | The wrapper takes the case's Model. The child starts from `init` (`tab: "overview"`). |
| 1b | The nested component as the case's root, no owner | no | The mount completes, the root logs `Failed` in `shared`: "/AccountPage reads the shared state of SessionProvider, and no SessionProvider is above it". Nothing renders. |
| 2 | `BrowserHost.Controllables` + `Controllable.pause(state)` with a state for the child's path | no (frozen) | The copy shows `billing` and the sign-out confirmation. It is `inert`, so a click does nothing. `Painted.fellBack` lists the wrapper and the provider, which started from `init` in the copy. The live tree keeps running hidden. |
| 3a | A seed prop (`initialTab`) passed through the wrapper's props, then `root.setProps` | yes, partly | The child starts on `billing`. Only what the component exposes as a seed prop can be set, and `init` reads it once: after `setProps`, the new user shows but the tab stays. `BrowserCase.mount` types the root's `setProps` as taking `never`, so it needs a cast. |
| 3b | `HtmlHydrate.hydrateEffect` into an empty container, with a state that has only the child's path | no effect | The child starts from `init`. With no entry for the root, the tree does not hydrate at all. |
| 3c | `hydrateEffect` over the server's HTML, with the child's state entry replaced | yes, but stale | The child's Model is `billing` and clicks work, but the adopted server nodes still show the old view in places (the confirmation is missing). Not usable. |
| 3e | `hydrateEffect` into an empty container, with the state from `HtmlServer.renderToHtml` of the wrapper and the child's entry replaced | **yes** | Every instance logs `Mounted` with `adopted: true`. The child starts with `tab: "billing", confirmingSignOut: true`, renders it, and then takes clicks normally (`security` after a click). |
| 3f | `hydrateEffect` into an empty container, with a hand-built state for every instance on the path | **yes** | Same as 3e. The root takes its hand-built Model too. |
| 3d | `ControlledInstance.dispatch` to the child, found through `Controllables` and the instance number in the `Mounted` log entry | yes | Both messages return `Updated`, and the child shows `billing` with the confirmation. This drives a nested instance with messages, not with a Model. |

The key part of 3e, in short:

```ts
const rendered = yield* HtmlServer.renderToHtml(Wrapper, props)
const childPath = Object.keys(rendered.state).find((path) => path.endsWith("/AccountPage[]"))!
const state = {
  ...rendered.state,
  [childPath]: Schema.encodeSync(Schema.toCodecJson(AccountPageModel))({ tab: "billing", confirmingSignOut: true })
}
const root = yield* HtmlHydrate.hydrateEffect(Wrapper, props, emptyContainer, state)
```

## What works

- **Live, from a Model:** 3e. Render the wrapper once with `HtmlServer.renderToHtml` to get every instance's path and starting state, replace the case component's entry with its encoded Model, and hydrate into an empty container. Every node is built fresh, every instance adopts its state, and the tree is live from then on. All the calls are public. Two details are not documented: the state entry for an instance is its Model encoded with `Schema.toCodecJson` (or `{ model, queries }` when the component has queries), and hydration needs an entry for the root.
- **Live, from messages:** 3d. `ControlledInstance.dispatch` sends a case's messages to a nested instance. thecasebook uses this for a wrapped case's `messages`.
- **Live, from props:** 3a, for components that take a seed prop.
- **Frozen:** 2. `Controllable.pause` paints any instance at any Model. thecasebook uses it for log stepping.

## What doesn't

- `Case.model` on a wrapper root (1a): the child starts from `init`.
- A case of a reader with no owner (1b): a required read fails at mount.
- Hydrating with a partial state (3b), or over server HTML rendered from a different state (3c).

## What thecasebook does

A case whose metadata names a wrapper (`Thecasebook.meta(cases, { wrap })`) mounts like this:

1. thecasebook builds a root component that renders the wrapper's providers around the case's component, with the case's props.
2. Without a `model`, it mounts that root with `BrowserHost.mountEffect`.
3. With a `model`, it renders the root with `HtmlServer.renderToHtml` (with the case's `layer`), replaces the case component's entry with the encoded Model, and hydrates into the empty frame container with `HtmlHydrate.hydrateEffect` (3e).
4. It sends the case's `messages` to the case component's instance with `ControlledInstance.dispatch` (3d), in order.
5. Props edits go through `root.setProps` on the wrapper root, which passes them down.

A case without a wrapper mounts with `BrowserCase.mount`, unchanged.

Costs of the workaround: the server render runs every `init` once more, and hydration replays `init` to recover its Commands. The state entry format is read from the installed source, not from a documented contract, so it can break with an upstream change.

## Draft issue for Effect-TS/ui (not posted)

**Title:** Case: start a nested instance from a Model, for components that need an owner above them

**Body:**

A `Case` can start its root from `model`, but a component that reads shared state needs its owner mounted above it, so its case has to mount a wrapper root. The wrapper then takes the case's Model and the component inside it starts from `init` (`caseRun.session` applies the Model only when `inst.parent === undefined`).

Today a tool can work around this with public APIs: render the wrapper with `HtmlServer.renderToHtml`, replace the nested instance's entry in the returned state with its Model encoded through `Schema.toCodecJson`, and hydrate into an empty container with `HtmlHydrate.hydrateEffect`. It works, but it runs every `init` twice and depends on the state entry format, which isn't documented.

Two possible shapes, either would remove the workaround:

1. Let a case set Models by path below its root, for example `models: { "SessionProvider[]/AccountPage[]": { tab: "billing" } }`, applied by `caseRun.session` the way the root's `model` is.
2. Let a case declare owner values, for example `shared: [[SessionProvider, { user }]]`, the way `Scene` already does with `s.shared(Owner, value)`. A required read would then resolve without an owner mounted, and the reader could be the case's root, so `model` applies as usual.

Option 2 also covers the common case where the wrapper exists only to satisfy a read. A smaller related fix: `BrowserCase.mount` returns `Renderer.Root<Model, Message>`, so `setProps` takes `never`. Typing it with the component's props would let a tool change a case's props without a cast.
