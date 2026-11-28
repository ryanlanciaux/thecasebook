import { Machine } from "@typeonce/effect-machine"
import { Effect, Schema } from "effect"

const Root = Machine.state({
  fields: { draft: Schema.String },
  states: {
    Idle: {},
    Loading: { fields: { query: Schema.String } },
    Ready: { fields: { query: Schema.String, items: Schema.Array(Schema.String) } },
    Failed: { fields: { query: Schema.String, message: Schema.String } }
  }
})

// The events share their tags with SearchPanel's messages, so the panel can
// hand a message to the machine as it is, and thecasebook's Machine tab can send
// one from a transition.
export const SearchEvent = Machine.events({
  UpdatedQuery: { draft: Schema.String },
  SubmittedSearch: {},
  SucceededRunSearch: { items: Schema.Array(Schema.String) },
  FailedRunSearch: { message: Schema.String },
  ClickedReset: {}
})

export const searchMachine = Machine.make({ root: Root, events: SearchEvent }).handle({
  root: () => ({ draft: "" }),
  initial: { target: "Idle" },
  on: { UpdatedQuery: { update: { root: ({ event }) => ({ draft: event.draft }) } } },
  states: {
    Idle: { on: { SubmittedSearch: { target: "Loading", data: ({ root }) => ({ query: root.draft }) } } },
    Loading: {
      on: {
        ClickedReset: { target: "Idle" },
        SucceededRunSearch: { target: "Ready", data: ({ event, state }) => ({ query: state.query, items: event.items }) },
        FailedRunSearch: { target: "Failed", data: ({ event, state }) => ({ query: state.query, message: event.message }) }
      }
    },
    Ready: {
      on: {
        ClickedReset: { target: "Idle" },
        SubmittedSearch: { target: "Loading", data: ({ root }) => ({ query: root.draft }) }
      }
    },
    Failed: {
      on: {
        ClickedReset: { target: "Idle" },
        SubmittedSearch: { target: "Loading", data: ({ root }) => ({ query: root.draft }) }
      }
    }
  }
})

/** The machine's snapshot as plain data, so it can be a component Model. */
export const SearchSnapshot = Schema.Struct({
  path: Schema.Literal(""),
  value: Schema.Struct({ _tag: Schema.Literal(""), draft: Schema.String }),
  state: Schema.Union([
    Schema.Struct({ path: Schema.Literal("Idle") }),
    Schema.Struct({
      path: Schema.Literal("Loading"),
      value: Schema.Struct({ _tag: Schema.Literal("Loading"), query: Schema.String })
    }),
    Schema.Struct({
      path: Schema.Literal("Ready"),
      value: Schema.Struct({ _tag: Schema.Literal("Ready"), query: Schema.String, items: Schema.Array(Schema.String) })
    }),
    Schema.Struct({
      path: Schema.Literal("Failed"),
      value: Schema.Struct({ _tag: Schema.Literal("Failed"), query: Schema.String, message: Schema.String })
    })
  ])
})
export type SearchSnapshot = typeof SearchSnapshot.Type

export const initialSnapshot = (): SearchSnapshot =>
  Effect.runSync(Machine.planInitial(searchMachine)).state as unknown as SearchSnapshot

export const planSearch = (snapshot: SearchSnapshot, event: unknown): SearchSnapshot =>
  Effect.runSync(Machine.plan(searchMachine, snapshot as never, event as never)).next as unknown as SearchSnapshot

/** The snapshot after each event in `events`, starting from the initial one. */
export const snapshotAfter = (...events: ReadonlyArray<unknown>): SearchSnapshot =>
  events.reduce<SearchSnapshot>((snapshot, event) => planSearch(snapshot, event), initialSnapshot())
