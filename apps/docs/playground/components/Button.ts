import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Button } from "@effect/ui-kit"
import { Schema } from "effect"

export const ButtonDemoProps = Schema.Struct({
  label: Schema.String,
  variant: Schema.Literals(["primary", "secondary", "danger"]),
  disabled: Schema.Boolean
})

export const ButtonDemoMessage = UiSchema.TaggedEnum({ Pressed: {} })

/** A styled ui-kit `Button` that counts its presses. */
export const ButtonDemo = Html.component({
  name: "Button",
  props: ButtonDemoProps,
  model: Schema.Struct({ presses: Schema.Number }),
  message: ButtonDemoMessage
}).make({
  init: () => ({ presses: 0 }),
  update: { Pressed: ($) => $.evolve({ presses: (n) => n + 1 }) },
  view: (h, model) =>
    h.div.class("stack").children(
      Button(h, { props: { disabled: h.props.disabled }, onPress: ButtonDemoMessage.Pressed() })
        .class("btn", `btn-${h.props.variant}`)
        .children(h.props.label),
      h.p.class("note").children(model.presses === 1 ? "Pressed 1 time" : `Pressed ${model.presses} times`)
    )
})
