import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"

export const FaultyMessage = UiSchema.TaggedEnum({ ClickedBreak: {} })

/** A component that fails on purpose, to show what the Problems tab reports. */
export const Faulty = Html.component({
  name: "Faulty",
  props: Schema.Struct({ failInView: Schema.Boolean }),
  model: Schema.Struct({ broken: Schema.Boolean }),
  message: FaultyMessage
}).make({
  init: () => ({ broken: false }),
  update: { ClickedBreak: () => ({ broken: true }) },
  view: (h, model) => {
    if (h.props.failInView || model.broken) throw new Error("Faulty failed to render on purpose.")
    return h.button
      .attr("type", "button")
      .class("rounded-md border border-border px-3 py-2 text-sm")
      .on("click", FaultyMessage.ClickedBreak())
      .children("Break me")
  }
})
