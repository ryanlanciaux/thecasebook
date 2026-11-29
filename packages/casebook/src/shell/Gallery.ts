/**
 * The gallery shell, written in Effect UI with the host's copy of it.
 */
import { Command, Mount, type View as UiView } from "@effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html"
import { Effect, Queue, Stream } from "effect"
import { type Control, defaultValue, getIn, type Json, remove, setIn } from "../controls.ts"
import { devices, resolveDevice, responsiveDevice } from "../devices.ts"
import type { CaseInfo, FromFrame, LogRow, MachineChart } from "../protocol.ts"
import { layoutChart } from "./chartLayout.ts"
import { frameUrl, type PanelTab, panelTabs, parseHash, printHash, type View } from "../url.ts"
import {
  CopyText,
  emptyFrame,
  frameMessages,
  hashChanges,
  PostToFrame,
  SearchInput,
  ShellMessage,
  type ShellModel,
  ShellModel as ShellModelSchema,
  WriteHash
} from "./state.ts"

type H = Html.H<ShellMessage>

const MeasureStage = Mount.makeStream("thecasebook/MeasureStage", {}, (node: HTMLElement) =>
  Stream.callback<{ readonly width: number; readonly height: number }>(Effect.fnUntraced(function*(queue) {
    const observer = yield* Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new ResizeObserver(() => {
          const box = node.getBoundingClientRect()
          Queue.offerUnsafe(queue, { width: Math.round(box.width), height: Math.round(box.height) })
        })
        observer.observe(node)
        return observer
      }),
      (observer) => Effect.sync(() => observer.disconnect())
    )
    return observer
  })))

const FocusSearch = HtmlCommand.Focus.make({ ref: SearchInput }).pipe(Command.asNoop)

const post = (args: Parameters<typeof PostToFrame.make>[0]) => PostToFrame.make(args).pipe(Command.asNoop)

/** Tells the frame to switch to the model's case, without reloading its document. */
const showCase = (model: ShellModel) =>
  post({ message: { _tag: "Show", id: model.view.id, theme: model.view.theme } })

const writeHash = (args: Parameters<typeof WriteHash.make>[0]) => WriteHash.make(args).pipe(Command.asNoop)

const tabLabels: Record<PanelTab, string> = {
  controls: "Controls",
  model: "Model",
  log: "Log",
  machine: "Machine",
  problems: "Problems"
}

const isResponsiveDevice = (model: ShellModel) => model.view.device === responsiveDevice

const deviceOf = (model: ShellModel) => resolveDevice(model.view.device) ?? devices[0]!

const matches = (info: CaseInfo, search: string) => {
  const q = search.trim().toLowerCase()
  return q === "" || `${info.group} ${info.title} ${info.component} ${info.key}`.toLowerCase().includes(q)
}

const visibleCases = (model: ShellModel) => model.catalog.filter((info) => matches(info, model.search))

const scale = (model: ShellModel) => {
  const device = deviceOf(model)
  if (!model.fit || model.stage.width === 0) return 1
  const pad = 48
  return Math.min(1, (model.stage.width - pad) / device.width, (model.stage.height - pad - 28) / device.height)
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2) ?? "undefined"

const urlOf = (view: View) => printHash(view)

// ---------------------------------------------------------------------------
// update helpers
// ---------------------------------------------------------------------------

const selectCase = (model: ShellModel, id: string): ShellModel => ({
  ...model,
  view: { ...model.view, id, at: undefined },
  // The frame document stays: `showCase` tells it to switch.
  frame: emptyFrame,
  jsonDrafts: {},
  modelDraft: null,
  snippet: null,
  log: [],
  pausedAt: null,
  pauseNote: "",
  replay: null,
  logFilter: null
})

const fromFrame = (model: ShellModel, message: FromFrame, base: string): ShellModel => {
  switch (message._tag) {
    case "Unloading":
      // The frame document is going away, by a case change or a reload such
      // as Vite's after an edit. Until the next one says Ready, it isn't.
      return { ...model, frame: { ...model.frame, ready: false } }
    case "Catalog": {
      // Every frame document sends its catalog first, so a new document
      // starts here: what the shell knew about the last one no longer holds.
      const next = {
        ...model,
        catalog: message.cases,
        catalogLoaded: true,
        catalogProblems: message.problems,
        frame: { ...emptyFrame },
        jsonDrafts: {},
        problems: [],
        log: [],
        pausedAt: null,
        pauseNote: "",
        replay: null
      }
      if (model.view.id === undefined && message.cases.length > 0) return selectCase(next, message.cases[0]!.id)
      return next
    }
    case "Mounted":
      return {
        ...model,
        frame: {
          ...model.frame,
          id: message.id,
          props: message.props,
          model: message.model,
          propsControl: message.propsControl,
          modelControl: message.modelControl,
          chart: message.chart,
          dispatchable: message.dispatchable,
          targetPath: message.targetPath,
          propsError: null,
          modelError: null
        },
        jsonDrafts: {},
        modelDraft: null
      }
    case "State":
      return {
        ...model,
        frame: { ...model.frame, model: message.model, props: message.props, active: message.active, enabled: message.enabled, propsError: null }
      }
    case "Problems":
      return { ...model, problems: message.problems }
    case "Rejected":
      return {
        ...model,
        frame: message.target === "props"
          ? { ...model.frame, propsError: message.message }
          : { ...model.frame, modelError: message.message }
      }
    case "Snippet":
      return { ...model, snippet: message.text }
    case "Ready":
      return { ...model, frame: { ...model.frame, ready: true } }
    case "Log":
      return { ...model, log: message.reset ? message.rows : [...model.log, ...message.rows].slice(-500) }
    case "Paused":
      return { ...model, pausedAt: message.seq, pauseNote: message.note }
    case "Replayed":
      return { ...model, replay: message.result }
  }
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export const makeShell = (base: string) =>
  Html.component({
    name: "thecasebook",
    model: ShellModelSchema,
    message: ShellMessage
  }).make({
    init: () => {
      const view = parseHash(location.hash)
      const stored = localStorage.getItem("thecasebook:shellTheme")
      return {
        catalog: [],
        catalogLoaded: false,
        catalogProblems: [],
        view,
        shellTheme: stored === "light" || stored === "dark" ? stored : "system",
        search: "",
        stage: { width: 0, height: 0 },
        fit: true,
        frameSrc: view.id === undefined ? base + "frame/" : frameUrl(base, view.id, { theme: view.theme }),
        frameNonce: 0,
        frame: emptyFrame,
        jsonDrafts: {},
        modelDraft: null,
        snippet: null,
        notice: null,
        problems: [],
        log: [],
        logFilter: null,
        pausedAt: null,
        pauseNote: "",
        replay: null,
        customWidth: 390,
        customHeight: 844
      }
    },
    subscriptions: () => [
      frameMessages,
      hashChanges,
      HtmlSubscription.shortcuts([{ key: "/", message: ShellMessage.PressedSlash() }])
    ],
    update: {
      ReceivedFrameMessage: ($, { message }) => {
        const next = fromFrame($.model, message, base)
        const commands: Array<ReturnType<typeof post>> = []
        if (next.view.id !== $.model.view.id) commands.push(writeHash({ hash: urlOf(next.view) }))
        // A new frame document (the first, or one Vite reloaded after an edit)
        // opens the case in its URL. When the shell is showing another, say so.
        if (message._tag === "Catalog" && next.view.id !== undefined) {
          const loaded = (next.frameSrc ?? "").split("?")[0]
          if (loaded !== frameUrl(base, next.view.id).split("?")[0]) commands.push(showCase(next))
        }
        if (message._tag === "Ready" && message.id !== "") {
          commands.push(post({ message: { _tag: "SetTheme", theme: next.view.theme } }))
          if (next.view.at !== undefined) commands.push(post({ message: { _tag: "PauseAt", seq: next.view.at } }))
        }
        return commands.length === 0 ? next : $.set(next).run(...commands)
      },
      ChangedHash: ($, { hash }) => {
        const view = parseHash(hash)
        const current = $.model
        if (view.id !== undefined && view.id !== current.view.id) {
          const selected = selectCase({ ...current, view: { ...view } }, view.id)
          return $.set(selected).run(showCase(selected))
        }
        const next = { ...current, view: { ...view, id: view.id ?? current.view.id } }
        return view.theme !== current.view.theme
          ? $.set(next).run(post({ message: { _tag: "SetTheme", theme: view.theme } }))
          : next
      },
      UpdatedSearch: ($, { text }) => $.evolve({ search: text }),
      PressedSlash: ($) => $.set($.model).run(FocusSearch),
      PressedListKey: ($, { key }) => {
        const visible = visibleCases($.model)
        if (visible.length === 0) return $.model
        const at = visible.findIndex((info) => info.id === $.model.view.id)
        const index = key === "ArrowDown"
          ? Math.min(visible.length - 1, at + 1)
          : key === "ArrowUp"
          ? Math.max(0, at < 0 ? 0 : at - 1)
          : at < 0 ? 0 : at
        const id = visible[index]!.id
        if (id === $.model.view.id) return $.model
        const next = selectCase($.model, id)
        return $.set(next).run(showCase(next), writeHash({ hash: urlOf(next.view) }))
      },
      ClickedCase: ($, { id }) => {
        const next = selectCase($.model, id)
        return $.set(next).run(showCase(next), writeHash({ hash: urlOf(next.view) }))
      },
      PickedDevice: ($, { device }) => {
        const id = device === "custom" ? `${$.model.customWidth}x${$.model.customHeight}` : device
        const next = { ...$.model, view: { ...$.model.view, device: id } }
        return $.set(next).run(writeHash({ hash: urlOf(next.view) }))
      },
      UpdatedCustomWidth: ($, { value }) => {
        const width = Number(value)
        if (!Number.isFinite(width) || width < 100) return $.evolve({ customWidth: width || 0 })
        const next = { ...$.model, customWidth: width, view: { ...$.model.view, device: `${width}x${$.model.customHeight}` } }
        return $.set(next).run(writeHash({ hash: urlOf(next.view) }))
      },
      UpdatedCustomHeight: ($, { value }) => {
        const height = Number(value)
        if (!Number.isFinite(height) || height < 100) return $.evolve({ customHeight: height || 0 })
        const next = { ...$.model, customHeight: height, view: { ...$.model.view, device: `${$.model.customWidth}x${height}` } }
        return $.set(next).run(writeHash({ hash: urlOf(next.view) }))
      },
      ClickedThemeToggle: ($) => {
        const theme = $.model.view.theme === "dark" ? "light" : "dark"
        const next = { ...$.model, view: { ...$.model.view, theme } as View }
        return $.set(next).run(
          post({ message: { _tag: "SetTheme", theme } }),
          writeHash({ hash: urlOf(next.view) })
        )
      },
      PickedShellTheme: ($, { theme }) => {
        localStorage.setItem("thecasebook:shellTheme", theme)
        return $.evolve({ shellTheme: theme })
      },
      ClickedFit: ($) => $.evolve({ fit: true }),
      ClickedActualSize: ($) => $.evolve({ fit: false }),
      ClickedCopyLink: ($) =>
        $.set($.model).run(CopyText.make({ text: location.origin + location.pathname + urlOf($.model.view), what: "Link" })),
      CompletedCopy: ($, { ok, what }) =>
        $.evolve({ notice: ok ? `${what} copied.` : `Could not copy the ${what.toLowerCase()}. Select it and copy it by hand.` }),
      MeasuredStage: ($, { width, height }) => $.evolve({ stage: { width, height } }),
      ClickedTab: ($, { tab }) => {
        const next = { ...$.model, view: { ...$.model.view, tab } }
        return $.set(next).run(writeHash({ hash: urlOf(next.view) }))
      },
      EditedControl: ($, { path, value }) => {
        const props = setIn(($.model.frame.props ?? {}) as Json, path, value as Json)
        const key = path.join(".")
        const { [key]: _, ...drafts } = $.model.jsonDrafts
        return $.set({ ...$.model, jsonDrafts: drafts, frame: { ...$.model.frame, props } })
          .run(post({ message: { _tag: "SetProps", props } }))
      },
      RemovedControl: ($, { path }) => {
        const props = setIn(($.model.frame.props ?? {}) as Json, path, remove)
        return $.set({ ...$.model, frame: { ...$.model.frame, props } })
          .run(post({ message: { _tag: "SetProps", props } }))
      },
      EditedJsonField: ($, { path, text }) => {
        const key = path.join(".")
        let parsed: Json
        try {
          parsed = JSON.parse(text) as Json
        } catch {
          return $.evolve({
            jsonDrafts: { ...$.model.jsonDrafts, [key]: text },
            frame: { ...$.model.frame, propsError: `${key}: not valid JSON.` }
          })
        }
        const props = setIn(($.model.frame.props ?? {}) as Json, path, parsed)
        return $.set({ ...$.model, jsonDrafts: { ...$.model.jsonDrafts, [key]: text }, frame: { ...$.model.frame, props } })
          .run(post({ message: { _tag: "SetProps", props } }))
      },
      ClickedReset: ($) =>
        $.set({ ...$.model, jsonDrafts: {}, modelDraft: null, frame: { ...$.model.frame, propsError: null, modelError: null } })
          .run(post({ message: { _tag: "Reset" } })),
      ClickedEditModel: ($) => $.evolve({ modelDraft: pretty($.model.frame.model) }),
      UpdatedModelDraft: ($, { text }) => $.evolve({ modelDraft: text }),
      ClickedApplyModel: ($) => {
        const text = $.model.modelDraft
        if (text === null) return $.model
        let parsed: unknown
        try {
          parsed = JSON.parse(text)
        } catch (error) {
          return $.evolve({ frame: { ...$.model.frame, modelError: `Not valid JSON: ${String(error)}` } })
        }
        // The draft stays until the frame mounts from it, so a rejected
        // Model can be fixed.
        return $.set({ ...$.model, frame: { ...$.model.frame, modelError: null } })
          .run(post({ message: { _tag: "Restart", model: parsed, useCaseModel: false } }))
      },
      ClickedCancelModelEdit: ($) => $.evolve({ modelDraft: null, frame: { ...$.model.frame, modelError: null } }),
      ClickedSaveAsCase: ($) => {
        const info = $.model.catalog.find((c) => c.id === $.model.view.id)
        const key = `${info?.key ?? "case"}Copy`
        return $.set($.model).run(post({ message: { _tag: "RequestSnippet", key, includeModel: true } }))
      },
      ClickedCloseSnippet: ($) => $.evolve({ snippet: null }),
      MovedLogSlider: ($, { index }) => {
        const rows = paintableRows($.model)
        const row = rows[index]
        if (row === undefined) return $.model
        const next = { ...$.model, view: { ...$.model.view, at: row.seq } }
        return $.set(next).run(
          post({ message: { _tag: "PauseAt", seq: row.seq } }),
          writeHash({ hash: urlOf(next.view) })
        )
      },
      ClickedLogRow: ($, { seq }) => {
        const next = { ...$.model, view: { ...$.model.view, at: seq } }
        return $.set(next).run(
          post({ message: { _tag: "PauseAt", seq } }),
          writeHash({ hash: urlOf(next.view) })
        )
      },
      ClickedResume: ($) => {
        const next = { ...$.model, pausedAt: null, view: { ...$.model.view, at: undefined } }
        return $.set(next).run(post({ message: { _tag: "Resume" } }), writeHash({ hash: urlOf(next.view) }))
      },
      ClickedReplay: ($) =>
        $.set({ ...$.model, replay: null, pausedAt: null, view: { ...$.model.view, at: undefined } })
          .run(post({ message: { _tag: "Replay" } })),
      ClickedCheckReplay: ($) => $.set({ ...$.model, replay: null }).run(post({ message: { _tag: "CheckReplay" } })),
      PickedLogFilter: ($, { value }) => $.evolve({ logFilter: value === "" ? null : Number(value) }),
      ClickedTransition: ($, { event }) =>
        $.model.frame.enabled.includes(event) && $.model.frame.dispatchable.includes(event)
          ? $.set($.model).run(post({ message: { _tag: "Dispatch", tag: event } }))
          : $.model
    },
    view: (h, model) => {
      const resolved = model.shellTheme
      return h.div
        .class("cb-app")
        .attr("data-theme", resolved)
        .children(
          TopBar(h, model),
          h.div.class("cb-body").children(
            Sidebar(h, model),
            Stage(h, model),
            Panel(h, model)
          )
        )
    }
  })

const paintableRows = (model: ShellModel): ReadonlyArray<LogRow> =>
  model.log.filter((row) => row.paintable && (model.logFilter === null || row.instance === model.logFilter))

// ---------------------------------------------------------------------------
// views
// ---------------------------------------------------------------------------

const Icon = (h: H, d: string) =>
  h.svg.attr("viewBox", "0 0 24 24").attr("width", "16").attr("height", "16").attr("aria-hidden", "true").class("cb-icon").children(
    h.path.attr("d", d).attr("fill", "none").attr("stroke", "currentColor").attr("stroke-width", "1.8").attr("stroke-linecap", "round").attr("stroke-linejoin", "round")
  )

const TopBar = (h: H, model: ShellModel) => {
  const isResponsive = isResponsiveDevice(model)
  const device = deviceOf(model)
  const isCustom = !isResponsive && devices.every((d) => d.id !== model.view.device)
  const info = model.catalog.find((c) => c.id === model.view.id)
  return h.header.class("cb-bar").children(
    h.div.class("cb-brand").children(
      h.span.class("cb-logo").attr("aria-hidden", "true"),
      h.strong("thecasebook")
    ),
    h.div.class("cb-crumb").children(
      info === undefined ? h.span.class("cb-dim").children("No case") : h.span(
        h.span.class("cb-dim").children(info.title + " / "),
        h.span(info.key)
      )
    ),
    h.div.class("cb-spacer"),
    h.label.class("cb-field").children(
      h.span.class("cb-sr").children("Device"),
      h.select
        .class("cb-select")
        .attr("data-testid", "device")
        .on("change", ({ value }) => ShellMessage.PickedDevice({ device: value }))
        .children(
          h.option.key(responsiveDevice).attr("value", responsiveDevice).prop("selected", isResponsive).children("Responsive"),
          devices.map((d) =>
            h.option.key(d.id).attr("value", d.id).prop("selected", !isResponsive && !isCustom && d.id === device.id).children(
              `${d.label}  ${d.width}x${d.height}`
            )
          ),
          h.option.key("custom").attr("value", "custom").prop("selected", isCustom).children("Custom size")
        )
    ),
    isCustom && h.div.class("cb-custom").children(
      h.input.class("cb-num").attr("type", "number").attr("aria-label", "Width").value(String(model.customWidth))
        .on("change", ({ value }) => ShellMessage.UpdatedCustomWidth({ value })),
      h.span.class("cb-dim").children("x"),
      h.input.class("cb-num").attr("type", "number").attr("aria-label", "Height").value(String(model.customHeight))
        .on("change", ({ value }) => ShellMessage.UpdatedCustomHeight({ value }))
    ),
    !isResponsive && h.div.class("cb-seg").attr("role", "group").attr("aria-label", "Zoom").children(
      h.button.attr("type", "button").class(model.fit ? "is-on" : "").on("click", ShellMessage.ClickedFit()).children("Fit"),
      h.button.attr("type", "button").class(!model.fit ? "is-on" : "").on("click", ShellMessage.ClickedActualSize()).children("100%")
    ),
    h.button
      .attr("type", "button")
      .class("cb-btn")
      .attr("data-testid", "theme-toggle")
      .attr("aria-pressed", model.view.theme === "dark" ? "true" : "false")
      .attr("title", "Case theme")
      .on("click", ShellMessage.ClickedThemeToggle())
      .children(
        model.view.theme === "dark"
          ? Icon(h, "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z")
          : Icon(h, "M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m0-11.4L4.9 4.9m14.2 14.2-1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"),
        h.span(model.view.theme === "dark" ? "Case: Dark" : "Case: Light")
      ),
    h.button.attr("type", "button").class("cb-btn").attr("data-testid", "copy-link").on("click", ShellMessage.ClickedCopyLink()).children(
      Icon(h, "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1m2 5a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"),
      h.span("Copy link")
    ),
    h.span.class("cb-bar-label").children("Gallery"),
    h.div.class("cb-seg").attr("role", "group").attr("aria-label", "Gallery theme").attr("title", "Theme of the gallery itself").children(
      (["system", "light", "dark"] as const).map((theme) =>
        h.button
          .key(theme)
          .attr("type", "button")
          .attr("data-shell-theme", theme)
          .attr("aria-pressed", model.shellTheme === theme ? "true" : "false")
          .class(model.shellTheme === theme ? "is-on" : "")
          .on("click", ShellMessage.PickedShellTheme({ theme }))
          .children(theme === "system" ? "Auto" : theme === "light" ? "Light" : "Dark")
      )
    )
  )
}

const Sidebar = (h: H, model: ShellModel) => {
  const visible = visibleCases(model)
  const groups = new Map<string, Map<string, Array<CaseInfo>>>()
  for (const info of visible) {
    const group = groups.get(info.group) ?? new Map<string, Array<CaseInfo>>()
    groups.set(info.group, group)
    const list = group.get(info.title) ?? []
    group.set(info.title, list)
    list.push(info)
  }
  const onKey = ({ key }: { readonly key: string }) =>
    key === "ArrowDown" || key === "ArrowUp" || key === "Enter" ? ShellMessage.PressedListKey({ key }) : undefined
  return h.nav.class("cb-sidebar").attr("aria-label", "Cases").children(
    h.div.class("cb-search").children(
      Icon(h, "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.3-4.3"),
      h.input
        .ref(SearchInput)
        .attr("type", "search")
        .attr("placeholder", "Search cases")
        .attr("aria-label", "Search cases")
        .attr("data-testid", "search")
        .value(model.search)
        .on("input", ({ value }) => ShellMessage.UpdatedSearch({ text: value }))
        .on("keydown", onKey, { preventDefault: true }),
      h.kbd.class("cb-kbd").children("/")
    ),
    h.div
      .class("cb-list")
      .attr("tabindex", "0")
      .attr("data-testid", "case-list")
      .on("keydown", onKey, { preventDefault: true })
      .children(
        !model.catalogLoaded
          ? h.p.class("cb-empty").children("Loading cases...")
          : visible.length === 0
          ? h.p.class("cb-empty").children(model.catalog.length === 0 ? "No cases found." : "No case matches the search.")
          : [...groups].map(([group, components]) =>
            h.section.key(group).class("cb-group").children(
              h.h2.class("cb-group-title").children(group),
              [...components].map(([title, cases]) =>
                h.div.key(title).class("cb-component").children(
                  h.h3.class("cb-component-title").children(title),
                  cases.map((info) =>
                    h.button
                      .key(info.id)
                      .attr("type", "button")
                      .attr("data-case", info.id)
                      .attr("aria-current", info.id === model.view.id ? "true" : "false")
                      .class("cb-case", info.id === model.view.id ? "is-on" : "")
                      .on("click", ShellMessage.ClickedCase({ id: info.id }))
                      .children(
                        h.span(info.key),
                        h.span.class("cb-badges").children(
                          info.hasModel && h.span.class("cb-badge").attr("title", "Starts from a Model").children("M"),
                          info.hasMessages && h.span.class("cb-badge").attr("title", "Sends messages").children("S"),
                          info.wrapped && h.span.class("cb-badge").attr("title", "Mounted inside providers").children("W")
                        )
                      )
                  )
                )
              )
            )
          ),
        model.catalogProblems.length > 0 &&
          h.p.class("cb-warn").children(`${model.catalogProblems.length} case file problem(s). See Problems.`)
      )
  )
}

const Stage = (h: H, model: ShellModel) => {
  const isResponsive = isResponsiveDevice(model)
  const device = deviceOf(model)
  const s = scale(model)
  const info = model.catalog.find((c) => c.id === model.view.id)
  // Every child of the stage has a key. The chips appear once the case list
  // arrives, and without keys the renderer replaced the canvas then, which
  // put a new iframe in the page and loaded the case a second time.
  return h.main.class("cb-stage").onMount(
    MeasureStage().pipe(Mount.map((size) => ShellMessage.MeasuredStage(size)))
  ).children(
    info !== undefined && h.div.key("chips").class("cb-chips").attr("role", "tablist").attr("aria-label", "Cases of " + info.title).children(
      model.catalog.filter((c) => c.component === info.component).map((c) =>
        h.button
          .key(c.id)
          .attr("type", "button")
          .attr("role", "tab")
          .attr("data-chip", c.key)
          .attr("aria-selected", c.id === model.view.id ? "true" : "false")
          .class("cb-chip", c.id === model.view.id ? "is-on" : "")
          .on("click", ShellMessage.ClickedCase({ id: c.id }))
          .children(c.key)
      )
    ),
    h.div.key("canvas").class("cb-canvas", isResponsive ? "cb-canvas-responsive" : "").children(
      h.div
        .class("cb-device", isResponsive ? "cb-device-responsive" : `cb-device-${device.kind}`)
        .style(
          isResponsive
            ? { width: "100%", height: "100%" }
            : { width: `${Math.round(device.width * s)}px`, height: `${Math.round(device.height * s)}px` }
        )
        .children(
          model.frameSrc !== undefined &&
            h.iframe
              .key(`${model.frameSrc}#${model.frameNonce}`)
              .class("cb-frame")
              .attr("title", "Case " + (model.view.id ?? ""))
              .attr("src", model.frameSrc)
              .attr("data-ready", model.frame.ready ? "true" : "false")
              .style(
                isResponsive
                  ? { width: "100%", height: "100%", transform: "none" }
                  : {
                      width: `${device.width}px`,
                      height: `${device.height}px`,
                      transform: `scale(${s})`,
                      transformOrigin: "0 0"
                    }
              )
        ),
      (!isResponsive || model.pausedAt !== null) && h.div.class("cb-size", isResponsive ? "cb-size-responsive" : "").children(
        !isResponsive && `${device.label} · ${device.width}x${device.height} · ${Math.round(s * 100)}%`,
        model.pausedAt !== null && h.span.class("cb-paused").children(isResponsive ? `Paused at #${model.pausedAt}` : ` · Paused at #${model.pausedAt}`)
      )
    ),
    model.problems.length > 0 &&
      h.button
        .key("problems")
        .attr("type", "button")
        .class("cb-problem-banner")
        .attr("data-testid", "problem-banner")
        .on("click", ShellMessage.ClickedTab({ tab: "problems" }))
        .children(`${model.problems.length} problem${model.problems.length === 1 ? "" : "s"}: ${model.problems[0]!.message}`),
    model.notice !== null && h.div.key("notice").class("cb-notice").attr("role", "status").children(model.notice)
  )
}

const Panel = (h: H, model: ShellModel) => {
  const tab = model.view.tab
  return h.aside.class("cb-panel").children(
    h.div.class("cb-tabs").attr("role", "tablist").children(
      panelTabs.map((t) =>
        h.button
          .key(t)
          .attr("type", "button")
          .attr("role", "tab")
          .attr("data-tab", t)
          .attr("aria-selected", t === tab ? "true" : "false")
          .class("cb-tab", t === tab ? "is-on" : "")
          .on("click", ShellMessage.ClickedTab({ tab: t }))
          .children(
            tabLabels[t],
            t === "problems" && model.problems.length > 0 && h.span.class("cb-count").children(String(model.problems.length))
          )
      )
    ),
    h.div.class("cb-panel-body").attr("data-panel", tab).children(
      tab === "controls"
        ? ControlsTab(h, model)
        : tab === "model"
        ? ModelTab(h, model)
        : tab === "log"
        ? LogTab(h, model)
        : tab === "machine"
        ? MachineTab(h, model)
        : ProblemsTab(h, model)
    ),
    model.snippet !== null && h.div.class("cb-snippet").attr("data-testid", "snippet").children(
      h.div.class("cb-row").children(
        h.strong("Case entry"),
        h.div.class("cb-spacer"),
        h.button.attr("type", "button").class("cb-btn cb-btn-quiet").on("click", ShellMessage.ClickedCloseSnippet()).children("Close")
      ),
      h.p.class("cb-dim").children("Paste this into the record passed to Case.make."),
      h.pre.class("cb-code").children(model.snippet)
    )
  )
}

const Actions = (h: H) =>
  h.div.class("cb-row cb-actions").children(
    h.button.attr("type", "button").class("cb-btn").attr("data-testid", "reset").on("click", ShellMessage.ClickedReset()).children("Reset"),
    h.button.attr("type", "button").class("cb-btn").attr("data-testid", "save-case").on("click", ShellMessage.ClickedSaveAsCase()).children("Save as case")
  )

const ControlsTab = (h: H, model: ShellModel) => {
  const control = model.frame.propsControl
  return h.div.class("cb-stack").children(
    Actions(h),
    model.frame.propsError !== null && h.pre.class("cb-error").attr("role", "alert").children(model.frame.propsError),
    control === null
      ? h.p.class("cb-empty").children(model.frame.id === undefined ? "Waiting for the frame..." : "This component takes no props.")
      : control._tag === "Struct"
      ? h.div.class("cb-form").attr("data-testid", "controls").children(
        control.fields.map((field) =>
          FieldView(h, model, [field.name], field.name, field.optional, field.description, field.control)
        )
      )
      : ControlView(h, model, [], control)
  )
}

const FieldView = (
  h: H,
  model: ShellModel,
  path: ReadonlyArray<string>,
  name: string,
  optional: boolean,
  description: string | undefined,
  control: Control
): UiView.Content<ShellMessage, never> => {
  const value = getIn(model.frame.props as Json, path)
  const unset = value === undefined
  return h.div.key(path.join(".")).class("cb-control").attr("data-control", path.join(".")).children(
    h.div.class("cb-control-head").children(
      h.span.class("cb-control-name").children(name),
      optional && h.label.class("cb-inline").children(
        h.input.attr("type", "checkbox").prop("checked", !unset).on("change", ({ checked }) =>
          checked
            ? ShellMessage.EditedControl({ path: [...path], value: defaultValue(control) })
            : ShellMessage.RemovedControl({ path: [...path] })
        ),
        h.span.class("cb-dim").children("set")
      ),
      h.span.class("cb-type").children(control._tag === "Json" ? control.type : control._tag.toLowerCase())
    ),
    description !== undefined && h.p.class("cb-dim").children(description),
    unset ? h.p.class("cb-dim").children("Not set") : ControlView(h, model, path, control)
  )
}

const ControlView = (h: H, model: ShellModel, path: ReadonlyArray<string>, control: Control): UiView.Content<ShellMessage, never> => {
  const value = getIn(model.frame.props as Json, path)
  const edit = (next: unknown) => ShellMessage.EditedControl({ path: [...path], value: next })
  switch (control._tag) {
    case "Text":
      return h.input.class("cb-input").attr("type", "text").value(typeof value === "string" ? value : "")
        .on("input", ({ value }) => edit(value))
    case "Number":
      return h.input.class("cb-input").attr("type", "number").value(typeof value === "number" ? String(value) : "")
        .on("input", ({ value }) => (value.trim() === "" || !Number.isFinite(Number(value)) ? undefined : edit(Number(value))))
    case "Switch":
      return h.label.class("cb-switch").children(
        h.input.attr("type", "checkbox").attr("role", "switch").prop("checked", value === true)
          .on("change", ({ checked }) => edit(checked)),
        h.span.class("cb-switch-track").attr("aria-hidden", "true"),
        h.span.class("cb-dim").children(value === true ? "true" : "false")
      )
    case "Select":
      return h.select.class("cb-select cb-input").on("change", ({ value }) => {
        const option = control.options[Number(value)]
        return option === undefined ? undefined : edit(option.value)
      }).children(
        control.options.map((option, i) =>
          h.option.key(String(i)).attr("value", String(i)).prop("selected", option.value === value).children(option.label)
        )
      )
    case "Fixed":
      return h.code.class("cb-fixed").children(JSON.stringify(control.value))
    case "Nullable":
      return h.div.class("cb-stack-sm").children(
        h.label.class("cb-inline").children(
          h.input.attr("type", "checkbox").prop("checked", value === null).on("change", ({ checked }) =>
            edit(checked ? null : defaultValue(control.inner))
          ),
          h.span.class("cb-dim").children("null")
        ),
        value !== null && value !== undefined && ControlView(h, model, path, control.inner)
      )
    case "Struct":
      return h.div.class("cb-nested").children(
        control.fields.map((field) =>
          FieldView(h, model, [...path, field.name], field.name, field.optional, field.description, field.control)
        )
      )
    case "Json": {
      const key = path.join(".")
      const text = model.jsonDrafts[key] ?? pretty(value)
      return h.textarea
        .class("cb-input cb-json")
        .attr("spellcheck", "false")
        .attr("rows", String(Math.min(8, text.split("\n").length + 1)))
        .value(text)
        .on("input", ({ value }) => ShellMessage.EditedJsonField({ path: [...path], text: value }))
    }
  }
}

const JsonTree = (h: H, value: unknown, key: string, depth: number): UiView.Content<ShellMessage, never> => {
  if (value !== null && typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value)
    return h.details.key(key).class("cb-tree-node").prop("open", depth < 3).children(
      h.summary.children(
        h.span.class("cb-tree-key").children(key),
        h.span.class("cb-dim").children(Array.isArray(value) ? ` [${entries.length}]` : ` {${entries.length}}`)
      ),
      h.div.class("cb-tree-children").children(entries.map(([k, v]) => JsonTree(h, v, k, depth + 1)))
    )
  }
  return h.div.key(key).class("cb-tree-leaf").children(
    h.span.class("cb-tree-key").children(key + ": "),
    h.span.class(`cb-tree-${value === null ? "null" : typeof value}`).children(JSON.stringify(value) ?? "undefined")
  )
}

const ModelTab = (h: H, model: ShellModel) =>
  h.div.class("cb-stack").children(
    h.div.class("cb-row cb-actions").children(
      model.modelDraft === null
        ? h.button.attr("type", "button").class("cb-btn").attr("data-testid", "edit-model").on("click", ShellMessage.ClickedEditModel()).children("Edit")
        : [
          h.button.attr("type", "button").class("cb-btn cb-btn-primary").attr("data-testid", "apply-model").on("click", ShellMessage.ClickedApplyModel()).children("Restart from this Model"),
          h.button.attr("type", "button").class("cb-btn").on("click", ShellMessage.ClickedCancelModelEdit()).children("Cancel")
        ],
      h.button.attr("type", "button").class("cb-btn").on("click", ShellMessage.ClickedReset()).children("Reset"),
      h.button.attr("type", "button").class("cb-btn").on("click", ShellMessage.ClickedSaveAsCase()).children("Save as case")
    ),
    model.frame.targetPath !== "" && h.p.class("cb-dim").children("Instance " + model.frame.targetPath),
    model.frame.modelError !== null && h.pre.class("cb-error").attr("role", "alert").children(model.frame.modelError),
    model.modelDraft !== null
      ? h.textarea
        .class("cb-input cb-json cb-model-editor")
        .attr("data-testid", "model-editor")
        .attr("spellcheck", "false")
        .attr("rows", "18")
        .value(model.modelDraft)
        .on("input", ({ value }) => ShellMessage.UpdatedModelDraft({ text: value }))
      : h.div.class("cb-tree").attr("data-testid", "model-tree").children(JsonTree(h, model.frame.model, "model", 0))
  )

const LogTab = (h: H, model: ShellModel) => {
  const rows = paintableRows(model)
  const instances = new Map<number, string>()
  for (const row of model.log) if (row.instance >= 0) instances.set(row.instance, row.path)
  const shown = model.log.filter((row) => model.logFilter === null || row.instance === model.logFilter).slice().reverse()
  const at = model.pausedAt === null ? rows.length - 1 : rows.findIndex((row) => row.seq === model.pausedAt)
  return h.div.class("cb-stack").children(
    h.div.class("cb-row cb-actions").children(
      h.button.attr("type", "button").class("cb-btn").attr("data-testid", "replay").on("click", ShellMessage.ClickedReplay()).children("Replay"),
      h.button.attr("type", "button").class("cb-btn").attr("data-testid", "check-replay").on("click", ShellMessage.ClickedCheckReplay()).children("Check replay"),
      model.pausedAt !== null &&
        h.button.attr("type", "button").class("cb-btn cb-btn-primary").attr("data-testid", "resume").on("click", ShellMessage.ClickedResume()).children("Resume")
    ),
    model.replay !== null && h.p.class(model.replay.divergence === undefined && model.replay.error === undefined ? "cb-ok" : "cb-error")
      .attr("data-testid", "replay-result")
      .children(
        model.replay.error !== undefined
          ? `Check failed: ${model.replay.error}`
          : model.replay.divergence === undefined
          ? `Reproduces. Replayed ${model.replay.replayed} message(s).`
          : `Diverges at #${model.replay.divergence.seq}: ${JSON.stringify(model.replay.divergence.message)}`
      ),
    h.label.class("cb-field cb-field-wide").children(
      h.span.class("cb-dim").children("Instance"),
      h.select.class("cb-select cb-input").attr("data-testid", "log-filter").on("change", ({ value }) => ShellMessage.PickedLogFilter({ value })).children(
        h.option.key("all").attr("value", "").prop("selected", model.logFilter === null).children("All instances"),
        [...instances].map(([instance, path]) =>
          h.option.key(String(instance)).attr("value", String(instance)).prop("selected", model.logFilter === instance).children(`#${instance} ${path}`)
        )
      )
    ),
    rows.length > 0 && h.div.class("cb-slider").children(
      h.input
        .attr("type", "range")
        .attr("data-testid", "log-slider")
        .attr("min", "0")
        .attr("max", String(rows.length - 1))
        .attr("step", "1")
        .value(String(Math.max(0, at)))
        .on("input", ({ value }) => ShellMessage.MovedLogSlider({ index: Number(value) })),
      h.span.class("cb-dim").children(
        model.pausedAt === null ? "Live" : `Paused at #${model.pausedAt}`
      )
    ),
    model.pauseNote !== "" && h.p.class("cb-dim").children(model.pauseNote),
    h.ol.class("cb-log").attr("data-testid", "log").children(
      shown.length === 0
        ? h.li.class("cb-empty").children("No entries yet.")
        : shown.map((row) =>
          h.li
            .key(String(row.seq))
            .class("cb-log-row", row.tag === "Failed" ? "is-failed" : "", row.seq === model.pausedAt ? "is-on" : "")
            .children(
              h.button
                .attr("type", "button")
                .attr("disabled", row.paintable ? undefined : "")
                .attr("title", row.paintable ? "Show the page at this entry" : "")
                .on("click", ShellMessage.ClickedLogRow({ seq: row.seq }))
                .children(
                  h.span.class("cb-seq").children("#" + row.seq),
                  h.span.class("cb-log-tag").children(row.tag),
                  h.span.class("cb-log-path").children(row.path),
                  h.span.class("cb-log-summary").children(row.summary)
                )
            )
        )
    )
  )
}

const MachineTab = (h: H, model: ShellModel) => {
  const chart = model.frame.chart
  if (chart === null) {
    return h.p.class("cb-empty").children("This case has no machine. Pass machine: ThecasebookMachine.describe(machine) to Thecasebook.meta.")
  }
  return MachineChartView(h, chart, model.frame.active, model.frame.enabled, model.frame.dispatchable)
}

const MachineChartView = (
  h: H,
  chart: MachineChart,
  active: ReadonlyArray<string>,
  enabled: ReadonlyArray<string>,
  dispatchable: ReadonlyArray<string>
) => {
  // The root's child states, laid out by chartLayout. Nested states are
  // listed in the transitions below but not drawn.
  const layout = layoutChart(chart)
  const { boxW, boxH } = layout
  return h.div.class("cb-stack").attr("data-testid", "machine").children(
    h.p.class("cb-dim").children(`Active: ${active.filter((p) => p !== "").join(", ") || "root"}`),
    h.svg.attr("viewBox", `0 0 ${layout.width} ${layout.height}`).attr("width", "100%").class("cb-chart").children(
      h.defs(
        h.marker.attr("id", "cb-arrow").attr("viewBox", "0 0 10 10").attr("refX", "9").attr("refY", "5")
          .attr("markerWidth", "5").attr("markerHeight", "5").attr("orient", "auto-start-reverse")
          .children(h.path.attr("d", "M 0 0 L 10 5 L 0 10 z").attr("fill", "context-stroke"))
      ),
      layout.edges.map((edge) => {
        const live = active.includes(edge.source)
        return h.g
          .key(edge.source + "->" + edge.target)
          .class("cb-edge", live ? "is-live" : "")
          .attr("data-edge", edge.source + "->" + edge.target)
          .attr("data-events", edge.events.join(" "))
          .children(
            h.path.class("cb-edge-hit").attr("d", edge.d),
            h.path.class("cb-edge-line").attr("d", edge.d).attr("marker-end", "url(#cb-arrow)"),
            h.svgText.class("cb-edge-label").attr("x", String(edge.label.x)).attr("y", String(edge.label.y))
              .attr("text-anchor", "middle").children(edge.events.join(", "))
          )
      }),
      layout.boxes.map((box) => {
        const on = active.includes(box.path)
        return h.g.key(box.path).class("cb-state", on ? "is-active" : "").attr("data-state", box.path).children(
          h.rect.attr("x", String(box.x)).attr("y", String(box.y)).attr("width", String(boxW)).attr("height", String(boxH)).attr("rx", "7"),
          h.svgText.attr("x", String(box.x + boxW / 2)).attr("y", String(box.y + boxH / 2 + 4)).attr("text-anchor", "middle").children(
            box.key + (box.initial ? " *" : "")
          )
        )
      })
    ),
    h.p.class("cb-dim").children("* initial state. Arrows out of the active state are highlighted. Hover an arrow for its events."),
    h.h3.class("cb-subtitle").children("Transitions"),
    h.ul.class("cb-transitions").children(
      chart.transitions.map((t, i) => {
        const live = active.includes(t.source) && enabled.includes(t.event)
        const sendable = live && dispatchable.includes(t.event)
        return h.li.key(String(i)).class(live ? "is-live" : "").children(
          h.button
            .attr("type", "button")
            .attr("data-event", t.event)
            .attr("data-source", t.source)
            .attr("disabled", sendable ? undefined : "")
            .attr(
              "title",
              sendable
                ? "Send the component message with this tag"
                : live
                ? "Enabled, but the component has no payload-free message with this tag"
                : "Not enabled in the current state"
            )
            .on("click", ShellMessage.ClickedTransition({ event: t.event }))
            .children(`${t.source || "root"} --${t.event}--> ${t.targets.join(", ") || "(stays)"}`)
        )
      })
    )
  )
}

const ProblemsTab = (h: H, model: ShellModel) => {
  const all = [
    ...model.catalogProblems.map((message) => ({ kind: "load", message, path: undefined, seq: undefined })),
    ...model.problems.filter((p) => p.kind !== "load" && p.kind !== "discovery")
  ]
  return h.div.class("cb-stack").attr("data-testid", "problems").children(
    all.length === 0
      ? h.p.class("cb-ok").children("No problems.")
      : h.ul.class("cb-problems").children(
        all.map((p, i) =>
          h.li.key(String(i)).class("cb-problem").children(
            h.span.class("cb-badge cb-badge-" + p.kind).children(p.kind),
            h.span(p.message)
          )
        )
      )
  )
}

