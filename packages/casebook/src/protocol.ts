/**
 * The messages the shell and a frame send each other with `postMessage`.
 * Each side checks what it receives with these Schemas and drops the rest.
 */
import { Schema } from "effect"
import type { Control } from "./controls.ts"

const LiteralValue = Schema.Union([Schema.String, Schema.Number, Schema.Boolean, Schema.Null])

export const ControlSchema: Schema.Codec<Control> = Schema.Union([
  Schema.TaggedStruct("Text", {}),
  Schema.TaggedStruct("Number", {}),
  Schema.TaggedStruct("Switch", {}),
  Schema.TaggedStruct("Select", { options: Schema.Array(Schema.Struct({ label: Schema.String, value: LiteralValue })) }),
  Schema.TaggedStruct("Fixed", { value: LiteralValue }),
  Schema.TaggedStruct("Struct", {
    fields: Schema.Array(Schema.Struct({
      name: Schema.String,
      optional: Schema.Boolean,
      description: Schema.UndefinedOr(Schema.String),
      control: Schema.suspend(() => ControlSchema)
    }))
  }),
  Schema.TaggedStruct("Nullable", { inner: Schema.suspend(() => ControlSchema) }),
  Schema.TaggedStruct("Json", { type: Schema.String })
]) as never

export const CaseInfo = Schema.Struct({
  id: Schema.String,
  component: Schema.String,
  key: Schema.String,
  title: Schema.String,
  group: Schema.String,
  file: Schema.String,
  hasModel: Schema.Boolean,
  hasMessages: Schema.Boolean,
  wrapped: Schema.Boolean,
  machine: Schema.Boolean
})
export type CaseInfo = typeof CaseInfo.Type

export const ProblemKind = Schema.Literals(["load", "mount", "service", "failed", "decode", "notFound", "discovery"])

export const Problem = Schema.Struct({
  kind: ProblemKind,
  message: Schema.String,
  path: Schema.UndefinedOr(Schema.String),
  seq: Schema.UndefinedOr(Schema.Number)
})
export type Problem = typeof Problem.Type

export const MachineChartSchema = Schema.Struct({
  nodes: Schema.Array(Schema.Struct({
    path: Schema.String,
    key: Schema.String,
    type: Schema.String,
    parent: Schema.UndefinedOr(Schema.String),
    initial: Schema.UndefinedOr(Schema.String),
    children: Schema.Array(Schema.String)
  })),
  transitions: Schema.Array(Schema.Struct({
    source: Schema.String,
    event: Schema.String,
    trigger: Schema.String,
    targets: Schema.Array(Schema.String)
  })),
  initial: Schema.String
})
export type MachineChart = typeof MachineChartSchema.Type

/** One row of the Log tab: a log entry as the frame summarises it. */
export const LogRow = Schema.Struct({
  seq: Schema.Number,
  tag: Schema.String,
  path: Schema.String,
  instance: Schema.Number,
  component: Schema.String,
  summary: Schema.String,
  /** Whether `Controllable.pause` can paint the page at this entry. */
  paintable: Schema.Boolean,
  frame: Schema.Unknown
})
export type LogRow = typeof LogRow.Type

export const ReplayResult = Schema.Struct({
  replayed: Schema.Number,
  divergence: Schema.UndefinedOr(Schema.Struct({
    seq: Schema.Number,
    message: Schema.Unknown,
    recorded: Schema.Unknown,
    recomputed: Schema.Unknown
  })),
  error: Schema.UndefinedOr(Schema.String)
})
export type ReplayResult = typeof ReplayResult.Type

export const FromFrame = Schema.Union([
  /** The frame document is unloading (`pagehide`). */
  Schema.TaggedStruct("Unloading", {}),
  Schema.TaggedStruct("Catalog", { cases: Schema.Array(CaseInfo), problems: Schema.Array(Schema.String) }),
  Schema.TaggedStruct("Mounted", {
    id: Schema.String,
    props: Schema.Unknown,
    model: Schema.Unknown,
    propsControl: Schema.NullOr(ControlSchema),
    modelControl: Schema.NullOr(ControlSchema),
    chart: Schema.NullOr(MachineChartSchema),
    /** Machine event tags that are also payload-free messages of the case's component. */
    dispatchable: Schema.Array(Schema.String),
    targetPath: Schema.String
  }),
  Schema.TaggedStruct("State", {
    model: Schema.Unknown,
    props: Schema.Unknown,
    active: Schema.Array(Schema.String),
    enabled: Schema.Array(Schema.String)
  }),
  Schema.TaggedStruct("Problems", { problems: Schema.Array(Problem) }),
  Schema.TaggedStruct("Rejected", { target: Schema.Literals(["props", "model"]), message: Schema.String }),
  Schema.TaggedStruct("Snippet", { text: Schema.String }),
  Schema.TaggedStruct("Ready", { id: Schema.String }),
  Schema.TaggedStruct("Log", { rows: Schema.Array(LogRow), reset: Schema.Boolean }),
  Schema.TaggedStruct("Paused", { seq: Schema.NullOr(Schema.Number), note: Schema.String }),
  Schema.TaggedStruct("Replayed", { result: ReplayResult })
])
export type FromFrame = typeof FromFrame.Type

export const ToFrame = Schema.Union([
  Schema.TaggedStruct("SetTheme", { theme: Schema.Literals(["light", "dark"]) }),
  /** Switches the frame to another case without reloading the document. `id` is empty for none. */
  Schema.TaggedStruct("Show", { id: Schema.UndefinedOr(Schema.String), theme: Schema.Literals(["light", "dark"]) }),
  Schema.TaggedStruct("SetProps", { props: Schema.Unknown }),
  Schema.TaggedStruct("Restart", { model: Schema.Unknown, useCaseModel: Schema.Boolean }),
  Schema.TaggedStruct("Reset", {}),
  Schema.TaggedStruct("RequestSnippet", { key: Schema.String, includeModel: Schema.Boolean }),
  Schema.TaggedStruct("PauseAt", { seq: Schema.Number }),
  Schema.TaggedStruct("Resume", {}),
  Schema.TaggedStruct("Replay", {}),
  Schema.TaggedStruct("CheckReplay", {}),
  Schema.TaggedStruct("Dispatch", { tag: Schema.String })
])
export type ToFrame = typeof ToFrame.Type

/** The envelope every message travels in, so other `postMessage` traffic is ignored. */
export const envelope = "thecasebook/v1"

export const wrap = (message: FromFrame | ToFrame) => ({ [envelope]: message })

const decodeFrom = Schema.decodeUnknownExit(FromFrame)
const decodeTo = Schema.decodeUnknownExit(ToFrame)

const open = (data: unknown): unknown =>
  typeof data === "object" && data !== null && envelope in data ? (data as Record<string, unknown>)[envelope] : undefined

/** Reads a message from a frame, or `undefined` when `data` isn't one. */
export const readFromFrame = (data: unknown): FromFrame | undefined => {
  const inner = open(data)
  if (inner === undefined) return undefined
  const exit = decodeFrom(inner)
  return exit._tag === "Success" ? exit.value : undefined
}

/** Reads a message from the shell, or `undefined` when `data` isn't one. */
export const readToFrame = (data: unknown): ToFrame | undefined => {
  const inner = open(data)
  if (inner === undefined) return undefined
  const exit = decodeTo(inner)
  return exit._tag === "Success" ? exit.value : undefined
}
