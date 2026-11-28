// Phase 0 spike: can a case start a component nested under a provider from a
// chosen Model, live? Each experiment mounts into its own container and
// writes what it saw to `window.__spike`. Run by scripts/spike.mjs.
import "../src/styles.css"
import { MessageLog, UiSchema } from "@effect/ui"
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "@effect/ui/html"
import { BrowserCase } from "@effect/ui/html/testing"
import { Case } from "@effect/ui/testing"
import { Effect, Exit, Layer, Schema, Scope } from "effect"
import { AccountPage, AccountPageMessage, AccountPageModel } from "../src/pages/AccountPage.ts"
import { SessionProvider, User } from "../src/session/SessionProvider.ts"

const user = { name: "Ada Lovelace", plan: "pro" } as const
const wanted = { tab: "billing", confirmingSignOut: true } as const

// A wrapper root: mounts the owner and renders the case's component inside it.
const WrapperMessage = UiSchema.TaggedEnum({ Noted: {} })
const AccountInSession = Html.component({
  name: "AccountInSession",
  props: Schema.Struct({ user: Schema.NullOr(User), initialTab: Schema.optional(Schema.Literals(["overview", "billing", "security"])) }),
  model: Schema.Struct({ wrapperNote: Schema.String }),
  message: WrapperMessage
}).make({
  init: () => ({ wrapperNote: "from init" }),
  update: ($) => $.model,
  view: (h) =>
    SessionProvider(h, {
      props: { user: h.props.user },
      view: () =>
        h.div(
          AccountPage(h, {
            props: h.props.initialTab === undefined ? {} : { initialTab: h.props.initialTab }
          })
        )
    })
})

type Result = Record<string, unknown>
const results: Record<string, Result> = {}

const container = (name: string) => {
  const section = document.createElement("section")
  section.dataset.experiment = name
  const el = document.createElement("div")
  section.append(el)
  document.body.append(section)
  return el
}

const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim()
const tabOf = (el: Element) => el.querySelector("[data-tab]")?.getAttribute("data-tab") ?? null
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

const run = async <A>(effect: Effect.Effect<A, unknown, Scope.Scope>) => {
  const scope = Effect.runSync(Scope.make())
  const exit = await Effect.runPromiseExit(Effect.provideService(effect, Scope.Scope, scope))
  return { exit, close: () => Effect.runPromise(Scope.close(scope, Exit.void)) }
}

const memoryLog = () => {
  const log = MessageLog.makeMemory({ size: 500 })
  const paths = () =>
    log.entries().flatMap((entry) =>
      entry._tag === "Mounted" ? [{ path: entry.path, instance: entry.instance, model: entry.model }] : []
    )
  return { log, paths, layer: Layer.succeed(MessageLog.MessageLog, log) }
}

const controllables = () => {
  const roots: Array<BrowserHost.Controllable> = []
  const layer = Layer.succeed(BrowserHost.Controllables, {
    register: (root) => {
      roots.push(root)
      return () => roots.splice(roots.indexOf(root), 1)
    }
  })
  return { roots, layer }
}

const childPathOf = (paths: ReadonlyArray<{ path: string }>) => paths.find((p) => p.path.endsWith("AccountPage[]"))?.path

// 1a. Wrapper as root, case.model set on the wrapper. The child starts from init.
const e1a = async () => {
  const el = container("1a")
  const log = memoryLog()
  const c = Case.make(AccountInSession, { x: { props: { user }, model: { wrapperNote: "from case" } } }).x
  const { exit, close } = await run(BrowserCase.mount(c, el).pipe(Effect.provide(log.layer)))
  await settle()
  results["1a wrapper root, case.model on wrapper"] = {
    mounted: Exit.isSuccess(exit),
    rootModel: Exit.isSuccess(exit) ? exit.value.model() : undefined,
    childTab: tabOf(el),
    paths: log.paths()
  }
  await close()
}

// 1b. The nested component as the case's root, with no owner above it.
const e1b = async () => {
  const el = container("1b")
  const log = memoryLog()
  const c = Case.make(AccountPage as any, { x: { props: {}, model: wanted } }).x as Case.Case<any, never>
  const { exit, close } = await run(BrowserCase.mount(c as never, el).pipe(Effect.provide(log.layer)) as Effect.Effect<any, unknown, Scope.Scope>)
  await settle()
  const failed = log.log.entries().filter((e) => e._tag === "Failed")
  results["1b nested component as root, no owner"] = {
    mounted: Exit.isSuccess(exit),
    text: textOf(el).slice(0, 120),
    failed: failed.map((f) => (f as MessageLog.Failed).in + ": " + String((f as MessageLog.Failed).cause).slice(0, 160))
  }
  await close()
}

// 2. Frozen paint: Controllable.pause with a per-path state.
const e2 = async () => {
  const el = container("2")
  const log = memoryLog()
  const ctl = controllables()
  const c = Case.make(AccountInSession, { x: { props: { user } } }).x
  const { close } = await run(BrowserCase.mount(c, el).pipe(Effect.provide([log.layer, ctl.layer])))
  await settle()
  const childPath = childPathOf(log.paths())!
  const painted = await Effect.runPromise(
    ctl.roots[0]!.pause((path) => (path === childPath ? { model: wanted } : undefined))
  )
  await settle()
  const copy = el.nextElementSibling as HTMLElement | null
  const before = copy === null ? null : tabOf(copy)
  // A click on the copy: it is inert, so nothing changes.
  ;(copy?.querySelectorAll("[role=tab]")[2] as HTMLElement | undefined)?.click()
  await settle()
  results["2 frozen paint with Controllable.pause"] = {
    childPath,
    painted,
    copyTab: before,
    copyShowsConfirm: copy === null ? null : textOf(copy).includes("Sign out now?"),
    copyInert: copy?.hasAttribute("inert") ?? null,
    tabAfterClickOnCopy: copy === null ? null : tabOf(copy),
    liveContainerHidden: el.style.display
  }
  await Effect.runPromise(ctl.roots[0]!.resume)
  await close()
}

// 3a. Props only: the wrapper passes a seed prop from the case's props.
const e3a = async () => {
  const el = container("3a")
  const c = Case.make(AccountInSession, { x: { props: { user, initialTab: "billing" } } }).x
  const { exit, close } = await run(BrowserCase.mount(c, el))
  await settle()
  const before = tabOf(el)
  // BrowserCase.mount types the root's props as never, so setProps needs a cast.
  if (Exit.isSuccess(exit)) {
    ;(exit.value.setProps as (props: unknown) => void)({ user: { name: "Grace Hopper", plan: "team" }, initialTab: "security" })
  }
  await settle()
  results["3a seed prop through wrapper props, then root.setProps"] = {
    childTab: before,
    afterSetProps: { tab: tabOf(el), heading: el.querySelector("h1")?.textContent }
  }
  await close()
}

// 3b. Hydration with a hand-built state keyed by instance path, into an
// empty container. HtmlHydrate.hydrateEffect takes a Renderer.State.
const e3b = async () => {
  const el = container("3b")
  const log = memoryLog()
  // Learn the child's path from a server render of the same tree.
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(AccountInSession, { user }))
  const childPath = Object.keys(rendered.state).find((k) => k.endsWith("AccountPage[]"))!
  const encoded = Schema.encodeSync(Schema.toCodecJson(AccountPageModel))(wanted)
  const state = { [childPath]: encoded }
  const { exit, close } = await run(
    HtmlHydrate.hydrateEffect(AccountInSession, { user }, el, state).pipe(Effect.provide(log.layer))
  )
  await settle()
  const startTab = tabOf(el)
  const confirm = textOf(el).includes("Sign out now?")
  ;(el.querySelectorAll("[role=tab]")[2] as HTMLElement | undefined)?.click()
  await settle()
  const afterClick = tabOf(el)
  ;(Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Sign out") as HTMLElement | undefined)?.click()
  await settle()
  results["3b hydrate with per-path state into an empty container"] = {
    mounted: Exit.isSuccess(exit),
    serverStateKeys: Object.keys(rendered.state),
    childPath,
    startTab,
    startShowsConfirm: confirm,
    tabAfterClick: afterClick,
    headingAfterSignOutClick: el.querySelector("h1")?.textContent ?? null,
    childMounted: log.paths().find((p) => p.path === childPath)
  }
  await close()
}

// 3c. Same, over the server's HTML, with the child's entry replaced.
const e3c = async () => {
  const el = container("3c")
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(AccountInSession, { user }))
  const childPath = Object.keys(rendered.state).find((k) => k.endsWith("AccountPage[]"))!
  const encoded = Schema.encodeSync(Schema.toCodecJson(AccountPageModel))(wanted)
  el.innerHTML = rendered.html
  const { exit, close } = await run(
    HtmlHydrate.hydrateEffect(AccountInSession, { user }, el, { ...rendered.state, [childPath]: encoded })
  )
  await settle()
  const startTab = tabOf(el)
  ;(el.querySelectorAll("[role=tab]")[0] as HTMLElement | undefined)?.click()
  await settle()
  results["3c hydrate over server HTML with the child's state replaced"] = {
    mounted: Exit.isSuccess(exit),
    startTab,
    startShowsConfirm: textOf(el).includes("Sign out now?"),
    tabAfterClick: tabOf(el)
  }
  await close()
}

// 3e. The server render's whole state, the child's entry replaced, into an
// empty container: every instance adopts its Model and builds fresh nodes.
const e3e = async () => {
  const el = container("3e")
  const log = memoryLog()
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(AccountInSession, { user }))
  const childPath = Object.keys(rendered.state).find((k) => k.endsWith("AccountPage[]"))!
  const encoded = Schema.encodeSync(Schema.toCodecJson(AccountPageModel))(wanted)
  const { exit, close } = await run(
    HtmlHydrate.hydrateEffect(AccountInSession, { user }, el, { ...rendered.state, [childPath]: encoded }).pipe(
      Effect.provide(log.layer)
    )
  )
  await settle()
  const startTab = tabOf(el)
  const startShowsConfirm = textOf(el).includes("Sign out now?")
  const startText = textOf(el).slice(0, 160)
  ;(el.querySelectorAll("[role=tab]")[2] as HTMLElement | undefined)?.click()
  await settle()
  const tabAfterClick = tabOf(el)
  ;(Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Sign out") as HTMLElement | undefined)?.click()
  await settle()
  results["3e hydrate with the server state, child entry replaced, empty container"] = {
    mounted: Exit.isSuccess(exit),
    startTab,
    startShowsConfirm,
    startText,
    tabAfterClick,
    childMounted: log.paths().find((p) => p.path === childPath),
    mountedEntries: log.log.entries().filter((e) => e._tag === "Mounted").map((e) => [(e as MessageLog.Mounted).path, (e as MessageLog.Mounted).adopted])
  }
  await close()
}

// 3f. A hand-built state with an entry for every instance on the way down,
// no server render.
const e3f = async () => {
  const el = container("3f")
  const toJson = (schema: Schema.Top, value: unknown) => Schema.encodeSync(Schema.toCodecJson(schema as never))(value as never)
  const state = {
    "/AccountInSession": toJson(AccountInSession.definition.model, { wrapperNote: "hand built" }),
    "/AccountInSession/SessionProvider[]": toJson(SessionProvider.definition.model, { signedOut: false }),
    "/AccountInSession/SessionProvider[]/AccountPage[]": toJson(AccountPageModel, wanted)
  }
  const { exit, close } = await run(HtmlHydrate.hydrateEffect(AccountInSession, { user }, el, state))
  await settle()
  const startTab = tabOf(el)
  const startShowsConfirm = textOf(el).includes("Sign out now?")
  ;(el.querySelectorAll("[role=tab]")[0] as HTMLElement | undefined)?.click()
  await settle()
  results["3f hand-built state for every instance on the path, empty container"] = {
    mounted: Exit.isSuccess(exit),
    rootModel: Exit.isSuccess(exit) ? exit.value.model() : undefined,
    startTab,
    startShowsConfirm,
    tabAfterClick: tabOf(el)
  }
  await close()
}

// 3d. Live messages to the nested instance through ControlledInstance.dispatch.
const e3d = async () => {
  const el = container("3d")
  const log = memoryLog()
  const ctl = controllables()
  const c = Case.make(AccountInSession, { x: { props: { user } } }).x
  const { close } = await run(BrowserCase.mount(c, el).pipe(Effect.provide([log.layer, ctl.layer])))
  await settle()
  const child = log.paths().find((p) => p.path.endsWith("AccountPage[]"))!
  const instance = ctl.roots[0]!.instance(child.instance)!
  const first = await Effect.runPromise(instance.dispatch(AccountPageMessage.ClickedTab({ tab: "billing" })))
  const second = await Effect.runPromise(instance.dispatch(AccountPageMessage.ClickedSignOut()))
  await settle()
  results["3d dispatch messages to the nested instance"] = {
    instance: { path: instance.path, component: instance.component },
    dispatched: [first, second],
    tab: tabOf(el),
    showsConfirm: textOf(el).includes("Sign out now?")
  }
  await close()
}

const main = async () => {
  for (const experiment of [e1a, e1b, e2, e3a, e3b, e3c, e3e, e3f, e3d]) {
    try {
      await experiment()
    } catch (error) {
      results[experiment.name] = { threw: String(error) }
    }
  }
  ;(window as unknown as { __spike: unknown }).__spike = results
  document.getElementById("out")!.textContent = JSON.stringify(results, null, 2)
}

main()
