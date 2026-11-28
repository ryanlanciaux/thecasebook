import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import { initialSnapshot, planSearch, SearchSnapshot } from "./searchMachine.ts"

export const SearchPanelMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { draft: Schema.String },
  SubmittedSearch: {},
  SucceededRunSearch: { items: Schema.Array(Schema.String) },
  FailedRunSearch: { message: Schema.String },
  ClickedReset: {}
})

export class RunSearch extends Command.Service<RunSearch>()("search/RunSearch", {
  args: { query: Schema.String },
  success: SearchPanelMessage
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ query }) =>
      Effect.sleep("300 millis").pipe(
        Effect.as(
          query.trim() === ""
            ? SearchPanelMessage.FailedRunSearch({ message: "Type something to search for." })
            : SearchPanelMessage.SucceededRunSearch({ items: [`${query} one`, `${query} two`, `${query} three`] })
        )
      )
    )
  )
}

export const SearchPanelProps = Schema.Struct({ placeholder: Schema.String })

const SearchPanelDef = Html.component({
  name: "SearchPanel",
  props: SearchPanelProps,
  model: SearchSnapshot,
  message: SearchPanelMessage
})

export const SearchPanelNoDeps = SearchPanelDef.make({
  init: () => initialSnapshot(),
  update: {
    UpdatedQuery: ($, message) => planSearch($.model, message),
    SubmittedSearch: ($, message) => {
      const next = planSearch($.model, message)
      return next.state.path === "Loading" && $.model.state.path !== "Loading"
        ? $.set(next).run(RunSearch.make({ query: next.state.value.query }))
        : next
    },
    SucceededRunSearch: ($, message) => planSearch($.model, message),
    FailedRunSearch: ($, message) => planSearch($.model, message),
    ClickedReset: ($, message) => planSearch($.model, message)
  },
  view: (h, model) => {
    const state = model.state
    return h.section.class("w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-sm").children(
      h.form
        .class("flex gap-2")
        .on("submit", SearchPanelMessage.SubmittedSearch(), { preventDefault: true })
        .children(
          h.input
            .class("flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm")
            .attr("placeholder", h.props.placeholder)
            .prop("value", model.value.draft)
            .on("input", ({ value }) => SearchPanelMessage.UpdatedQuery({ draft: value })),
          h.button
            .attr("type", "submit")
            .class("rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground")
            .children("Search")
        ),
      h.div.class("mt-4 text-sm").attr("data-state", state.path).children(
        state.path === "Idle"
          ? h.p.class("text-muted-foreground").children("Enter a query and press Search.")
          : state.path === "Loading"
          ? h.p.class("text-muted-foreground").children(`Searching for "${state.value.query}"...`)
          : state.path === "Ready"
          ? h.ul.class("space-y-1").children(
            state.value.items.map((item) => h.li.key(item).class("rounded bg-muted px-2 py-1").children(item))
          )
          : h.p.class("text-danger").attr("role", "alert").children(state.value.message),
        state.path !== "Idle" &&
          h.button
            .attr("type", "button")
            .class("mt-3 text-xs text-muted-foreground underline")
            .on("click", SearchPanelMessage.ClickedReset())
            .children("Reset")
      )
    )
  }
})

export const SearchPanel = SearchPanelNoDeps.pipe(Component.provide(RunSearch.layer))
