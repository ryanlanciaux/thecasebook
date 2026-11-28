import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Checkbox } from "@effect/ui-kit"
import { Schema } from "effect"

export const CheckboxDemoProps = Schema.Struct({
  label: Schema.String,
  disabled: Schema.Boolean
})

export const CheckboxDemoMessage = UiSchema.TaggedEnum({ ToggledBox: { checked: Schema.Boolean } })

/** A ui-kit `Checkbox` with its own markup, checked state in the Model. */
export const CheckboxDemo = Html.component({
  name: "Checkbox",
  props: CheckboxDemoProps,
  model: Schema.Struct({ checked: Schema.Boolean }),
  message: CheckboxDemoMessage
}).make({
  init: () => ({ checked: false }),
  update: { ToggledBox: ($, { checked }) => $.evolve({ checked }) },
  view: (h, model) =>
    h.div.class("stack").children(
      Checkbox(h, {
        props: { checked: model.checked, disabled: h.props.disabled },
        onEmit: { Toggled: ({ checked }) => CheckboxDemoMessage.ToggledBox({ checked }) },
        view: (checkbox) =>
          h.label.class("check-row").children(
            checkbox.root(h.button.class("box")).children(checkbox.indicator(h.span.class("tick")).children("\u2713")),
            h.props.label
          )
      }),
      h.p.class("note").children(model.checked ? "Checked" : "Not checked")
    )
})
