/**
 * The shell's Model, messages, Commands and Subscriptions.
 */
import { Command, Subscription, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import {
  CaseInfo,
  ControlSchema,
  FromFrame,
  LogRow,
  MachineChartSchema,
  Problem,
  readFromFrame,
  ReplayResult,
  ToFrame,
  wrap
} from "../protocol.ts"
import { panelTabs } from "../url.ts"

export const ShellTheme = Schema.Literals(["system", "light", "dark"])
export type ShellTheme = typeof ShellTheme.Type

export const Theme = Schema.Literals(["light", "dark"])

export const ViewState = Schema.Struct({
  id: Schema.UndefinedOr(Schema.String),
  theme: Theme,
  device: Schema.String,
  tab: Schema.Literals(panelTabs),
  at: Schema.UndefinedOr(Schema.Number)
})

export const FrameView = Schema.Struct({
  /** The case the frame mounted, once it said so. */
  id: Schema.UndefinedOr(Schema.String),
  ready: Schema.Boolean,
  props: Schema.Unknown,
  model: Schema.Unknown,
  propsControl: Schema.NullOr(ControlSchema),
  modelControl: Schema.NullOr(ControlSchema),
  chart: Schema.NullOr(MachineChartSchema),
  dispatchable: Schema.Array(Schema.String),
  active: Schema.Array(Schema.String),
  enabled: Schema.Array(Schema.String),
  targetPath: Schema.String,
  propsError: Schema.NullOr(Schema.String),
  modelError: Schema.NullOr(Schema.String)
})
export type FrameView = typeof FrameView.Type

export const emptyFrame: FrameView = {
  id: undefined,
  ready: false,
  props: null,
  model: null,
  propsControl: null,
  modelControl: null,
  chart: null,
  dispatchable: [],
  active: [],
  enabled: [],
  targetPath: "",
  propsError: null,
  modelError: null
}

export const ShellModel = Schema.Struct({
  catalog: Schema.Array(CaseInfo),
  catalogLoaded: Schema.Boolean,
  catalogProblems: Schema.Array(Schema.String),
  view: ViewState,
  shellTheme: ShellTheme,
  search: Schema.String,
  stage: Schema.Struct({ width: Schema.Number, height: Schema.Number }),
  fit: Schema.Boolean,
  /** The iframe's src. It changes only when another case is chosen or reset. */
  frameSrc: Schema.UndefinedOr(Schema.String),
  frameNonce: Schema.Number,
  frame: FrameView,
  /** Text of JSON fields being edited, by path, while they don't parse. */
  jsonDrafts: Schema.Record(Schema.String, Schema.String),
  modelDraft: Schema.NullOr(Schema.String),
  snippet: Schema.NullOr(Schema.String),
  notice: Schema.NullOr(Schema.String),
  problems: Schema.Array(Problem),
  log: Schema.Array(LogRow),
  logFilter: Schema.NullOr(Schema.Number),
  pausedAt: Schema.NullOr(Schema.Number),
  pauseNote: Schema.String,
  replay: Schema.NullOr(ReplayResult),
  customWidth: Schema.Number,
  customHeight: Schema.Number
})
export type ShellModel = typeof ShellModel.Type

export const ShellMessage = UiSchema.TaggedEnum({
  ReceivedFrameMessage: { message: FromFrame },
  ChangedHash: { hash: Schema.String },
  UpdatedSearch: { text: Schema.String },
  PressedSlash: {},
  PressedListKey: { key: Schema.String },
  ClickedCase: { id: Schema.String },
  PickedDevice: { device: Schema.String },
  UpdatedCustomWidth: { value: Schema.String },
  UpdatedCustomHeight: { value: Schema.String },
  ClickedThemeToggle: {},
  PickedShellTheme: { theme: ShellTheme },
  ClickedFit: {},
  ClickedActualSize: {},
  ClickedCopyLink: {},
  CompletedCopy: { ok: Schema.Boolean, what: Schema.String },
  MeasuredStage: { width: Schema.Number, height: Schema.Number },
  ClickedTab: { tab: Schema.Literals(panelTabs) },
  EditedControl: { path: Schema.Array(Schema.String), value: Schema.Unknown },
  RemovedControl: { path: Schema.Array(Schema.String) },
  EditedJsonField: { path: Schema.Array(Schema.String), text: Schema.String },
  ClickedReset: {},
  ClickedEditModel: {},
  UpdatedModelDraft: { text: Schema.String },
  ClickedApplyModel: {},
  ClickedCancelModelEdit: {},
  ClickedSaveAsCase: {},
  ClickedCloseSnippet: {},
  MovedLogSlider: { index: Schema.Number },
  ClickedLogRow: { seq: Schema.Number },
  ClickedResume: {},
  ClickedReplay: {},
  ClickedCheckReplay: {},
  PickedLogFilter: { value: Schema.String },
  ClickedTransition: { event: Schema.String }
})
export type ShellMessage = typeof ShellMessage.Type

export const SearchInput = Html.ref("ThecasebookSearch", "input")

/** Sends a message to the stage's frame. */
export const PostToFrame = Command.make("thecasebook/PostToFrame", { args: { message: ToFrame } }, ({ message }) =>
  Effect.sync(() => {
    const frame = document.querySelector<HTMLIFrameElement>("iframe.cb-frame")
    frame?.contentWindow?.postMessage(wrap(message), location.origin)
  }))

/** Writes the view to the URL hash without adding a history entry. */
export const WriteHash = Command.make("thecasebook/WriteHash", { args: { hash: Schema.String } }, ({ hash }) =>
  Effect.sync(() => {
    if (location.hash !== hash) history.replaceState(history.state, "", hash)
  }))

/** Copies text to the clipboard. */
export const CopyText = Command.make(
  "thecasebook/CopyText",
  { args: { text: Schema.String, what: Schema.String } },
  ({ text, what }) =>
    Effect.promise(() =>
      navigator.clipboard.writeText(text).then(
        () => ShellMessage.CompletedCopy({ ok: true, what }),
        () => ShellMessage.CompletedCopy({ ok: false, what })
      )
    )
)

export const FocusSearch = HtmlCommand.focus(SearchInput, () => ShellMessage.ClickedCloseSnippet())

/** Messages from frames on this origin, checked with `FromFrame`. */
export const frameMessages = Subscription.make("thecasebook/frameMessages", "window", () =>
  Stream.callback<ShellMessage>(Effect.fnUntraced(function*(queue) {
    const listener = (event: MessageEvent) => {
      if (event.origin !== location.origin) return
      const message = readFromFrame(event.data)
      if (message !== undefined) Queue.offerUnsafe(queue, ShellMessage.ReceivedFrameMessage({ message }))
    }
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("message", listener)),
      () => Effect.sync(() => window.removeEventListener("message", listener))
    )
  })))

/** The hash as the user changes it, by hand or with Back. */
export const hashChanges = Subscription.make("thecasebook/hashChanges", "window", () =>
  Stream.callback<ShellMessage>(Effect.fnUntraced(function*(queue) {
    const listener = () => Queue.offerUnsafe(queue, ShellMessage.ChangedHash({ hash: location.hash }))
    yield* Effect.acquireRelease(
      Effect.sync(() => window.addEventListener("hashchange", listener)),
      () => Effect.sync(() => window.removeEventListener("hashchange", listener))
    )
  })))
