import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Input } from "@effect/ui-kit"
import { Schema } from "effect"

export const InputDemoProps = Schema.Struct({
  label: Schema.String,
  placeholder: Schema.String,
  disabled: Schema.Boolean
})

export const InputDemoMessage = UiSchema.TaggedEnum({ UpdatedValue: { value: Schema.String } })

/** A labelled ui-kit `Input` whose value lives in the Model. */
export const InputDemo = Html.component({
  name: "Input",
  props: InputDemoProps,
  model: Schema.Struct({ value: Schema.String }),
  message: InputDemoMessage
}).make({
  init: () => ({ value: "" }),
  update: { UpdatedValue: ($, { value }) => $.evolve({ value }) },
  view: (h, model) =>
    h.div.class("stack").children(
      h.label.class("field").children(
        h.span.class("field-label").children(h.props.label),
        Input(h, {
          props: { value: model.value, disabled: h.props.disabled },
          onUpdate: ({ value }) => InputDemoMessage.UpdatedValue({ value })
        })
          .class("text")
          .attr("placeholder", h.props.placeholder)
      ),
      h.p.class("note").children(model.value.length === 1 ? "1 character" : `${model.value.length} characters`)
    )
})
