/**
 * The frame page: loads the host's case modules, mounts the case its URL
 * names with the host's own Effect UI, and talks to the shell with
 * `postMessage`. The same page, loaded on its own, is what `thecasebook render`
 * and `thecasebook shoot` screenshot.
 */
import { MessageLog, type Renderer } from "@effect/ui"
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "@effect/ui/html"
import { BrowserCase } from "@effect/ui/html/testing"
import { Story } from "@effect/ui/testing"
import { Cause, Context, Effect, Exit, Layer, Schema, Scope } from "effect"
import { caseEntry } from "../codegen.ts"
import { controlFor, type Control } from "../controls.ts"
import { defaultGroup, discover, type Entry, titleOf } from "../discovery.ts"
import type { Wrapper } from "../index.ts"
import {
  type CaseInfo,
  type FromFrame,
  type LogRow,
  type Problem,
  readToFrame,
  type ReplayResult,
  type ToFrame,
  wrap
} from "../protocol.ts"
import { parseFrameUrl, type Theme } from "../url.ts"

/** How the frame shows the light and dark themes. */
export interface ThemeAdapter {
  /** Class set on `<html>` in dark mode. `dark` by default. */
  readonly darkClass?: string | undefined
  /** Class set on `<html>` in light mode. None by default. */
  readonly lightClass?: string | undefined
  /** An attribute set on `<html>` to `light` or `dark`, such as `data-theme`. */
  readonly attribute?: string | undefined
}

export interface FrameConfig {
  readonly base: string
  readonly theme?: ThemeAdapter | undefined
  /**
   * `DevTools.layer` from `@effect/ui-devtools`, when the app runs
   * `DevToolsVite.plugin`. The frame builds it once and sends its entries
   * and roots there too, so the overlay and the DevTools MCP server see the
   * case. Snapshot frames skip it.
   */
  readonly devtools?: (() => Layer.Layer<never>) | undefined
}

/** What `thecasebook render` and `shoot` read from the page. */
export interface FrameState {
  ready: boolean
  id: string | undefined
  theme: Theme
  model: unknown
  props: unknown
  problems: Array<Problem>
  log: Array<LogRow>
  catalog: Array<CaseInfo>
}

/** What `thecasebook render`, `shoot` and the MCP server call on a frame page. */
export interface FrameControl {
  /**
   * Decodes JSON messages with the case component's message Schema and
   * sends them to it in order, then waits for the log to go quiet.
   */
  readonly send: (messages: ReadonlyArray<unknown>) => Promise<{ readonly sent: number; readonly error: string | undefined }>
  /** Shows the page as it was at a log entry, with `Controllable.pause`. */
  readonly pauseAt: (seq: number) => Promise<{ readonly paused: boolean; readonly note: string }>
}

declare global {
  interface Window {
    __thecasebook?: FrameState
    __thecasebookControl?: FrameControl
  }
}

const anyComponent = (entry: Entry) =>
  entry.case.component as unknown as {
    readonly definition: {
      readonly name: string
      readonly props?: Schema.Top
      readonly model: Schema.Top
      readonly message: Schema.Top
      readonly queries?: object
    }
  } & ((h: unknown, options: unknown) => unknown)

const toJson = (schema: Schema.Top | undefined, value: unknown): unknown => {
  if (schema === undefined) return MessageLog.structural(value)
  const exit = Schema.encodeUnknownExit(Schema.toCodecJson(schema as Schema.Codec<unknown, unknown>))(value)
  return Exit.isSuccess(exit) ? exit.value : MessageLog.structural(value)
}

const fromJson = (schema: Schema.Top, json: unknown): Exit.Exit<unknown, Schema.SchemaError> =>
  Schema.decodeUnknownExit(Schema.toCodecJson(schema as Schema.Codec<unknown, unknown>))(json) as never

const errorText = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Cause.pretty(exit.cause).split("\n").slice(0, 12).join("\n") : ""

const firstLine = (text: string) => text.split("\n").find((line) => line.trim() !== "")?.trim() ?? text

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

// The root thecasebook builds around a wrapped case, cached per wrapper and component.
const wrapperRoots = new WeakMap<Wrapper, Map<unknown, unknown>>()
const wrapperRoot = (wrapper: Wrapper, entry: Entry) => {
  const component = anyComponent(entry)
  let byComponent = wrapperRoots.get(wrapper)
  if (byComponent === undefined) wrapperRoots.set(wrapper, (byComponent = new Map()))
  let root = byComponent.get(component)
  if (root === undefined) {
    root = Html.component({
      name: wrapper.name,
      props: Schema.Struct({ props: Schema.Any }),
      model: Schema.Null,
      message: Schema.Never
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => wrapper.wrap(h, () => component(h, { props: h.props.props }))
    })
    byComponent.set(component, root)
  }
  return root as BrowserHost.HtmlRoot<never> & Parameters<typeof BrowserHost.mountEffect>[0]
}

const summaryOf = (entry: MessageLog.Entry): string => {
  switch (entry._tag) {
    case "Update": {
      const message = entry.message as { readonly _tag?: string } | undefined
      return `${message?._tag ?? "message"} from ${entry.source._tag}`
    }
    case "Mounted":
      return entry.adopted ? "mounted (adopted state)" : "mounted"
    case "CommandStarted":
    case "CommandEnded":
    case "CommandInterrupted":
      return (entry as { readonly issued?: { readonly name?: string } }).issued?.name ?? entry._tag
    case "Failed":
      return `${entry.in}: ${firstLine(Cause.pretty(entry.cause))}`
    case "SessionStarted":
      return entry.app
    case "FetchStarted":
      return entry.query
    default:
      return ""
  }
}

interface Mounted {
  readonly entry: Entry
  readonly scope: Scope.Closeable
  readonly root: Renderer.Root<unknown, unknown, unknown>
  readonly wrapped: boolean
  readonly log: MessageLog.Memory
  readonly controllable: () => BrowserHost.Controllable | undefined
  targetPath: string
  props: unknown
  model: unknown
}

/** Starts the frame page. The plugin's frame entry calls this. */
export const runFrame = async (
  modules: Readonly<Record<string, () => Promise<unknown>>>,
  config: FrameConfig
): Promise<void> => {
  const container = document.getElementById("thecasebook-root")!
  const url = parseFrameUrl(config.base, location.pathname, location.search)
  const state: FrameState = (window.__thecasebook = {
    ready: false,
    id: url.id,
    theme: url.theme,
    model: undefined,
    props: undefined,
    problems: [],
    log: [],
    catalog: []
  })
  const encoder = MessageLog.makeEncoder()
  const rawPost = (message: FromFrame) => {
    if (window.parent !== window) window.parent.postMessage(wrap(message), location.origin)
  }
  const post = rawPost
  window.addEventListener("pagehide", () => post({ _tag: "Unloading" }))

  // One frame document serves every case: the shell sends `Show` to switch,
  // so the module graph, the app's CSS and the Effect runtime load once. The
  // queue is held until discovery and the first case are done.
  let handler: ((message: ToFrame) => Promise<void>) | undefined
  let release!: () => void
  let queue: Promise<void> = new Promise<void>((resolve) => {
    release = resolve
  })
  let showCase!: (id: string | undefined) => Promise<void>
  let onMessageError!: (error: unknown) => void
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return
    const message = readToFrame(event.data)
    if (message === undefined) return
    queue = queue
      .then(async () => {
        if (message._tag === "SetTheme") applyTheme(message.theme)
        else if (message._tag === "Show") {
          applyTheme(message.theme)
          await showCase(message.id)
        } else await handler?.(message)
      })
      .catch((error) => onMessageError(error))
  })

  // Theme.
  const applyTheme = (theme: Theme) => {
    state.theme = theme
    const html = document.documentElement
    const dark = config.theme?.darkClass ?? "dark"
    html.classList.toggle(dark, theme === "dark")
    const light = config.theme?.lightClass
    if (light !== undefined) html.classList.toggle(light, theme === "light")
    if (config.theme?.attribute !== undefined) html.setAttribute(config.theme.attribute, theme)
    html.style.colorScheme = theme
  }
  applyTheme(url.theme)
  if (url.snapshot) {
    const style = document.createElement("style")
    style.dataset.thecasebook = "snapshot"
    style.textContent =
      "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}" +
      // The Effect UI DevTools launcher, which DevToolsVite.plugin adds to every page.
      "iframe[data-effect-ui-devtools]{display:none!important}"
    document.head.append(style)
  }

  // Discovery.
  const files = Object.keys(modules)
  const loaded = await Promise.allSettled(files.map((file) => modules[file]!()))
  const loadProblems: Array<Problem> = []
  const namespaces: Array<{ file: string; exports: unknown }> = []
  loaded.forEach((result, i) => {
    if (result.status === "fulfilled") namespaces.push({ file: files[i]!, exports: result.value })
    else loadProblems.push({ kind: "load", message: `${files[i]}: ${String(result.reason)}`, path: undefined, seq: undefined })
  })
  const found = discover(namespaces)
  for (const problem of found.problems) loadProblems.push({ kind: "discovery", message: problem, path: undefined, seq: undefined })
  state.catalog = found.entries.map((entry) => ({
    id: entry.id,
    component: entry.component,
    key: entry.key,
    title: titleOf(entry),
    group: entry.meta.group ?? defaultGroup,
    file: entry.file,
    hasModel: entry.case.model !== undefined,
    hasMessages: (entry.case.messages?.length ?? 0) > 0,
    wrapped: entry.meta.wrap !== undefined,
    machine: entry.meta.machine !== undefined
  }))
  post({ _tag: "Catalog", cases: state.catalog, problems: loadProblems.map((p) => p.message) })

  let problems: Array<Problem> = [...loadProblems]
  const setProblems = (next: Array<Problem>) => {
    problems = next
    state.problems = next
    post({ _tag: "Problems", problems: next })
  }
  const addProblem = (problem: Problem) => setProblems([...problems, problem])

  const markReady = async (id: string) => {
    await document.fonts.ready
    await nextFrame()
    await nextFrame()
    if ((state.id ?? "") !== id) return
    document.documentElement.setAttribute("data-thecasebook-ready", "")
    state.ready = true
    post({ _tag: "Ready", id })
  }

  const disposeNone = async () => {}
  let dispose: () => Promise<void> = disposeNone
  let generation = 0

  // DevTools, built once for the page, when the app uses it.
  let devtools: { readonly log: MessageLog.MessageLog; readonly controllables: BrowserHost.Controllables } | undefined
  if (config.devtools !== undefined && !url.snapshot) {
    const pageScope = Effect.runSync(Scope.make())
    const built = await Effect.runPromiseExit(Effect.provideService(Layer.build(config.devtools()), Scope.Scope, pageScope))
    if (Exit.isSuccess(built)) {
      devtools = {
        log: Context.get(built.value as Context.Context<never>, MessageLog.MessageLog),
        controllables: Context.get(built.value as Context.Context<never>, BrowserHost.Controllables)
      }
    } else {
      loadProblems.push({ kind: "mount", message: `DevTools did not start: ${firstLine(errorText(built))}`, path: undefined, seq: undefined })
    }
  }

  showCase = async (id) => {
    await dispose()
    dispose = disposeNone
    const gen = ++generation
    const post = (message: FromFrame) => {
      if (gen === generation) rawPost(message)
    }
    document.documentElement.removeAttribute("data-thecasebook-ready")
    state.ready = false
    state.id = id
    state.model = undefined
    state.props = undefined
    state.log = []
    container.replaceChildren()
    container.removeAttribute("style")
    if (id === undefined) {
      setProblems([...loadProblems])
      await markReady("")
      return
    }
    const entry = found.entries.find((e) => e.id === id)
    if (entry === undefined) {
      setProblems([...loadProblems, { kind: "notFound", message: `No case named ${id}.`, path: undefined, seq: undefined }])
      await markReady(id)
      return
    }
    // The URL's `at` applies to the document's first case only.
    const at = firstShow ? url.at : undefined
    firstShow = false

    const layout = entry.meta.layout ?? "centered"
    if (layout === "padded") container.style.padding = "24px"
    if (layout === "centered") {
      container.style.cssText = "display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;box-sizing:border-box"
    }

    const component = anyComponent(entry)
    const propsSchema = component.definition.props
    const modelSchema = component.definition.model
    const machine = entry.meta.machine
    let current: Mounted | undefined
    let flushQueued = false
    let lastSent = ""
    let rows: Array<LogRow> = []
    let paused = false

    const flush = () => {
      flushQueued = false
      const mounted = current
      if (mounted === undefined) return
      const model = toJson(modelSchema, mounted.model)
      const props = toJson(propsSchema, mounted.props)
      state.model = model
      state.props = props
      const active = machine?.active(mounted.model) ?? []
      const enabled = machine?.enabled(mounted.model) ?? []
      const key = JSON.stringify([model, props, active])
      if (key !== lastSent) {
        lastSent = key
        post({ _tag: "State", model, props, active: [...active], enabled: [...enabled] })
      }
    }
    const queueFlush = () => {
      if (flushQueued) return
      flushQueued = true
      queueMicrotask(flush)
    }

    let pendingRows: Array<LogRow> = []
    let rowsQueued = false
    const flushRows = () => {
      rowsQueued = false
      if (pendingRows.length === 0) return
      post({ _tag: "Log", rows: pendingRows, reset: false })
      pendingRows = []
    }

    const record = (mounted: Mounted, entry: MessageLog.Entry) => {
      if (entry._tag === "Mounted" && mounted.wrapped && mounted.targetPath === "" &&
        entry.component.definition.name === component.definition.name) {
        mounted.targetPath = entry.path
      }
      if ("path" in entry && entry.path === mounted.targetPath) {
        if (entry._tag === "Mounted" || entry._tag === "Update") {
          mounted.model = entry.model
          mounted.props = entry.props
          queueFlush()
        } else if (entry._tag === "PropsChanged") {
          mounted.props = entry.props
          queueFlush()
        }
      }
      if (entry._tag === "Failed") {
        const text = Cause.pretty(entry.cause)
        addProblem({
          kind: /not found|Service not found|missing service/i.test(text) ? "service" : "failed",
          message: `${entry.path} failed in ${entry.in}: ${firstLine(text)}`,
          path: entry.path,
          seq: entry.seq
        })
      }
      let frame: unknown
      try {
        frame = encoder.encode(entry)
      } catch {
        frame = null
      }
      const row: LogRow = {
        seq: entry.seq,
        tag: entry._tag,
        path: "path" in entry ? entry.path : "",
        instance: "instance" in entry ? entry.instance : -1,
        component: "component" in entry ? entry.component.definition.name : "",
        summary: summaryOf(entry),
        paintable: entry._tag === "Update" || entry._tag === "Mounted",
        frame
      }
      rows.push(row)
      if (rows.length > 500) rows = rows.slice(-500)
      state.log = rows
      pendingRows.push(row)
      if (!rowsQueued) {
        rowsQueued = true
        setTimeout(flushRows, 30)
      }
    }

    const unmount = async () => {
      const was = current
      current = undefined
      if (was !== undefined) await Effect.runPromise(Scope.close(was.scope, Exit.void))
      container.replaceChildren()
    }

    // Mounts the case, with props (decoded) and a Model to start from.
    const mount = async (options: { readonly props: unknown; readonly model: unknown }) => {
      document.documentElement.removeAttribute("data-thecasebook-ready")
      state.ready = false
      paused = false
      await unmount()
      setProblems([...loadProblems])
      rows = []
      state.log = []
      lastSent = ""
      post({ _tag: "Log", rows: [], reset: true })
      const scope = Effect.runSync(Scope.make())
      const log = MessageLog.makeMemory({ size: 2_000 })
      const controllables: Array<BrowserHost.Controllable> = []
      const wrapper = entry.meta.wrap
      const holder: { mounted?: Mounted } = {}
      const devtoolsLog = devtools?.log
      const recording: MessageLog.MessageLog = {
        enabled: true,
        record: (logged) => {
          log.record(logged)
          if (devtoolsLog?.enabled === true) devtoolsLog.record(logged)
          try {
            if (holder.mounted !== undefined) record(holder.mounted, logged)
            else early.push(logged)
          } catch {
            // A sink must not throw.
          }
        }
      }
      const early: Array<MessageLog.Entry> = []
      const provide = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(MessageLog.MessageLog, recording),
          Effect.provideService(BrowserHost.Controllables, {
            register: (root) => {
              controllables.push(root)
              const unregister = devtools?.controllables.register(root)
              return () => {
                const at = controllables.indexOf(root)
                if (at >= 0) controllables.splice(at, 1)
                unregister?.()
              }
            }
          })
        )

      const program = Effect.gen(function*() {
        const c = entry.case
        if (wrapper === undefined) {
          return yield* BrowserCase.mount(
            { ...c, props: options.props, model: options.model } as never,
            container
          ) as Effect.Effect<Renderer.Root<unknown, unknown, unknown>, never, Scope.Scope>
        }
        const Root = wrapperRoot(wrapper, entry)
        const rootProps = { props: options.props }
        const context = c.layer === undefined ? undefined : yield* Layer.build(c.layer as Layer.Layer<any>)
        const withLayer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          context === undefined ? effect : Effect.provideContext(effect, context as never)
        if (options.model === undefined) {
          return yield* withLayer(BrowserHost.mountEffect(Root, rootProps, container)) as Effect.Effect<
            Renderer.Root<unknown, unknown, unknown>,
            never,
            Scope.Scope
          >
        }
        // Route 3e of the spike: render the wrapper once to learn every
        // instance's path and starting state, put the case's Model at the
        // case component's path, and hydrate into the empty container.
        const rendered = yield* withLayer(HtmlServer.renderToHtml(Root, rootProps, { budget: "0 millis" })).pipe(
          // This render only finds paths and starting state: keep it out of the case's log.
          Effect.provideService(MessageLog.MessageLog, MessageLog.noop)
        )
        const suffix = `/${component.definition.name}[]`
        const childPath = Object.keys(rendered.state).find((path) => path.endsWith(suffix))
        if (childPath === undefined) return yield* Effect.die(new Error(`The wrapper ${wrapper.name} did not render ${component.definition.name}.`))
        const encodedModel = toJson(modelSchema, options.model)
        const previous = rendered.state[childPath]
        const hasQueries = component.definition.queries !== undefined && Object.keys(component.definition.queries).length > 0
        const childState = hasQueries && typeof previous === "object" && previous !== null
          ? { ...(previous as object), model: encodedModel }
          : encodedModel
        return yield* withLayer(
          HtmlHydrate.hydrateEffect(Root, rootProps, container, { ...rendered.state, [childPath]: childState })
        ) as Effect.Effect<Renderer.Root<unknown, unknown, unknown>, never, Scope.Scope>
      })

      const exit = await Effect.runPromiseExit(
        Effect.provideService(provide(program), Scope.Scope, scope) as Effect.Effect<Renderer.Root<unknown, unknown, unknown>>
      )
      if (Exit.isFailure(exit)) {
        const text = Cause.pretty(exit.cause)
        addProblem({
          kind: /not found/i.test(text) ? "service" : "mount",
          message: `Mounting ${entry.id} failed: ${firstLine(text)}`,
          path: undefined,
          seq: undefined
        })
        await Effect.runPromise(Scope.close(scope, Exit.void))
        await markReady(entry.id)
        return
      }
      const mounted: Mounted = {
        entry,
        scope,
        root: exit.value,
        wrapped: wrapper !== undefined,
        log,
        controllable: () => controllables[0],
        targetPath: wrapper === undefined ? exit.value.path : "",
        props: options.props,
        model: wrapper === undefined ? exit.value.model() : undefined
      }
      holder.mounted = mounted
      current = mounted
      for (const logged of early.splice(0)) record(mounted, logged)

      // A wrapped case's messages go to the case's component, not the wrapper.
      const messages = entry.case.messages ?? []
      if (wrapper !== undefined && messages.length > 0) await dispatchAll(mounted, messages)

      post({
        _tag: "Mounted",
        id: entry.id,
        props: toJson(propsSchema, mounted.props),
        model: toJson(modelSchema, mounted.model),
        propsControl: propsSchema === undefined ? null : hiddenRemoved(controlFor(propsSchema)),
        modelControl: controlFor(modelSchema),
        chart: machine === undefined ? null : machine.chart() as never,
        dispatchable: machine === undefined ? [] : dispatchableTags(machine.chart().transitions.map((t) => t.event)),
        targetPath: mounted.targetPath
      })
      flush()
      if (firstMount && at !== undefined) await pauseAt(at)
      firstMount = false
      await markReady(entry.id)
    }
    let firstMount = true

    // The tags the Machine tab can send: ones that decode as a message of the
    // case's component with no payload.
    const dispatchableTags = (tags: ReadonlyArray<string>) =>
      [...new Set(tags)].filter((tag) =>
        Exit.isSuccess(Schema.decodeUnknownExit(component.definition.message as Schema.Codec<unknown, unknown>)({ _tag: tag }))
      )

    const hiddenRemoved = (control: Control): Control => {
      const hide = entry.meta.controls?.hide
      if (hide === undefined || control._tag !== "Struct") return control
      return { ...control, fields: control.fields.filter((field) => !hide.includes(field.name)) }
    }

    const targetInstance = (mounted: Mounted) => {
      const entries = mounted.log.entries()
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i]!
        if (e._tag === "Mounted" && e.path === mounted.targetPath) return mounted.controllable()?.instance(e.instance)
      }
      return undefined
    }

    const dispatchAll = async (mounted: Mounted, messages: ReadonlyArray<unknown>) => {
      const instance = targetInstance(mounted)
      if (instance === undefined) {
        addProblem({ kind: "mount", message: `Could not find ${mounted.targetPath} to send messages to.`, path: undefined, seq: undefined })
        return
      }
      for (const message of messages) await Effect.runPromise(instance.dispatch(message))
    }

    // The case's declared props. An Effect is run again by the mount.
    const declaredProps = () => entry.case.props

    let startModel: unknown = entry.case.model

    const pauseAt = async (seq: number): Promise<{ readonly paused: boolean; readonly note: string }> => {
      const mounted = current
      const controllable = mounted?.controllable()
      if (mounted === undefined || controllable === undefined) return { paused: false, note: "Nothing is mounted." }
      const states = new Map<string, BrowserHost.Recorded>()
      for (const e of mounted.log.entries()) {
        if (e.seq > seq) break
        if (e._tag === "Mounted" || e._tag === "Update") {
          states.set(e.path, { model: e.model, props: e.props, ...(e.queries === undefined ? {} : { queries: e.queries }) })
        } else if (e._tag === "Unmounted") states.delete(e.path)
      }
      const exit = await Effect.runPromiseExit(controllable.pause((path) => states.get(path)))
      paused = Exit.isSuccess(exit)
      const note = Exit.isSuccess(exit)
        ? [
          exit.value.fellBack.length > 0 ? `Started from init: ${exit.value.fellBack.join(", ")}.` : "",
          exit.value.fallbacks.length > 0 ? `Showing a fallback: ${exit.value.fallbacks.join(", ")}.` : "",
          exit.value.skipped.length > 0 ? `Not painted: ${exit.value.skipped.join(", ")}.` : ""
        ].filter((s) => s !== "").join(" ")
        : `Could not paint: ${errorText(exit)}`
      post({ _tag: "Paused", seq: paused ? seq : null, note })
      return { paused, note }
    }

    const resume = async () => {
      const controllable = current?.controllable()
      if (controllable !== undefined) await Effect.runPromise(controllable.resume)
      paused = false
      post({ _tag: "Paused", seq: null, note: "" })
    }

    // Remounts from the case's start and sends again what came from outside
    // the component: DOM events and dispatched messages.
    const replay = async () => {
      const mounted = current
      if (mounted === undefined) return
      const sent = mounted.log.entries().flatMap((e) =>
        e._tag === "Update" && e.path === mounted.targetPath &&
          (e.source._tag === "DomEvent" || e.source._tag === "Dispatch")
          ? [e.message]
          : []
      )
      const caseMessages = new Set(entry.case.messages ?? [])
      await mount({ props: mounted.props, model: startModel })
      const next = current
      if (next !== undefined) await dispatchAll(next, sent.filter((m) => !caseMessages.has(m)))
    }

    const checkReplay = () => {
      const mounted = current
      if (mounted === undefined) return
      let result: ReplayResult
      try {
        const replayed = Story.fromLog(entry.case.component as never, mounted.log.entries(), { path: mounted.targetPath })
        result = {
          replayed: replayed.replayed,
          divergence: replayed.divergence === undefined ? undefined : {
            seq: replayed.divergence.seq,
            message: MessageLog.structural(replayed.divergence.message),
            recorded: MessageLog.structural(replayed.divergence.recorded.model),
            recomputed: MessageLog.structural(replayed.divergence.recomputed.model)
          },
          error: undefined
        }
      } catch (error) {
        result = { replayed: 0, divergence: undefined, error: String(error) }
      }
      post({ _tag: "Replayed", result })
    }

    const handle = async (message: ToFrame) => {
      switch (message._tag) {
        case "SetTheme":
          return applyTheme(message.theme)
        case "SetProps": {
          if (propsSchema === undefined || current === undefined) return
          const exit = fromJson(propsSchema, message.props)
          if (Exit.isFailure(exit)) {
            post({ _tag: "Rejected", target: "props", message: errorText(exit) })
            return
          }
          current.props = exit.value
          const setProps = current.root.setProps as (props: unknown) => void
          setProps(current.wrapped ? { props: exit.value } : exit.value)
          queueFlush()
          return
        }
        case "Restart": {
          let model: unknown = entry.case.model
          if (!message.useCaseModel) {
            const exit = fromJson(modelSchema, message.model)
            if (Exit.isFailure(exit)) {
              post({ _tag: "Rejected", target: "model", message: errorText(exit) })
              return
            }
            model = exit.value
          }
          startModel = model
          return mount({ props: current?.props ?? declaredProps(), model })
        }
        case "Reset":
          startModel = entry.case.model
          return mount({ props: declaredProps(), model: entry.case.model })
        case "RequestSnippet": {
          const mounted = current
          if (mounted === undefined) return
          const text = caseEntry(message.key, {
            props: mounted.props,
            ...(message.includeModel ? { model: mounted.model } : {})
          })
          post({ _tag: "Snippet", text })
          return
        }
        case "PauseAt":
          await pauseAt(message.seq)
          return
        case "Resume":
          return resume()
        case "Replay":
          return replay()
        case "CheckReplay":
          return checkReplay()
        case "Dispatch": {
          const mounted = current
          if (mounted === undefined || paused) return
          // Sends the component message whose tag matches a machine event.
          const instance = targetInstance(mounted)
          if (instance === undefined) return
          const exit = Schema.decodeUnknownExit(instance.message as Schema.Codec<unknown, unknown>)({ _tag: message.tag })
          if (Exit.isFailure(exit)) {
            addProblem({ kind: "decode", message: `${message.tag} needs a payload, so it can't be sent from the chart.`, path: undefined, seq: undefined })
            return
          }
          await Effect.runPromise(instance.dispatch(exit.value))
          return
        }
      }
    }

    // Waits until no entry has been logged for `quiet` ms, or `limit` ms.
    const settleLog = async (quiet = 150, limit = 3_000) => {
      const started = Date.now()
      let count = current?.log.entries().length ?? 0
      let since = Date.now()
      while (Date.now() - started < limit) {
        await new Promise((resolve) => setTimeout(resolve, 25))
        const now = current?.log.entries().length ?? 0
        if (now !== count) {
          count = now
          since = Date.now()
        } else if (Date.now() - since >= quiet) break
      }
      await nextFrame()
      await nextFrame()
    }

    window.__thecasebookControl = {
      send: async (messages) => {
        const mounted = current
        if (mounted === undefined) return { sent: 0, error: "Nothing is mounted." }
        const decoded: Array<unknown> = []
        for (const [i, json] of messages.entries()) {
          const exit = fromJson(component.definition.message, json)
          if (Exit.isFailure(exit)) return { sent: 0, error: `Message ${i} does not decode: ${errorText(exit)}` }
          decoded.push(exit.value)
        }
        await dispatchAll(mounted, decoded)
        await settleLog()
        flush()
        return { sent: decoded.length, error: undefined }
      },
      pauseAt
    }


    handler = handle
    dispose = async () => {
      generation++
      handler = undefined
      delete window.__thecasebookControl
      await unmount()
      container.removeAttribute("style")
    }
    await mount({ props: declaredProps(), model: entry.case.model })
  }
  let firstShow = true
  onMessageError = (error) => addProblem({ kind: "mount", message: String(error), path: undefined, seq: undefined })

  await showCase(url.id)
  release()
}
