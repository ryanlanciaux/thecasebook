import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"

export const ButtonVariant = Schema.Literals(["primary", "secondary", "ghost", "danger"])

export const ButtonProps = Schema.Struct({
  label: Schema.String,
  variant: ButtonVariant,
  size: Schema.optional(Schema.Literals(["sm", "md", "lg"])),
  disabled: Schema.Boolean
})

export const ButtonMessage = UiSchema.TaggedEnum({ ClickedButton: {} })

export const ButtonEvents = UiSchema.TaggedEnum({ Pressed: {} })

const variants = {
  primary: "bg-primary text-primary-foreground hover:opacity-90",
  secondary: "bg-muted text-foreground border border-border hover:bg-border",
  ghost: "bg-transparent text-foreground hover:bg-muted",
  danger: "bg-danger text-white hover:opacity-90"
} as const

const sizes = { sm: "px-2.5 py-1 text-xs", md: "px-3.5 py-2 text-sm", lg: "px-5 py-2.5 text-base" } as const

export const Button = Html.component({
  name: "Button",
  props: ButtonProps,
  model: Schema.Struct({ presses: Schema.Number }),
  message: ButtonMessage,
  events: ButtonEvents
}).make({
  init: () => ({ presses: 0 }),
  update: ($) =>
    $.props.disabled ? $.model : $.evolve({ presses: (n) => n + 1 }).emit(ButtonEvents.Pressed()),
  view: (h, model) =>
    h.button
      .attr("type", "button")
      .attr("data-presses", String(model.presses))
      .disabled(h.props.disabled)
      .class(
        "inline-flex items-center gap-2 rounded-md font-medium transition disabled:opacity-50 disabled:cursor-not-allowed",
        variants[h.props.variant],
        sizes[h.props.size ?? "md"]
      )
      .on("click", ButtonMessage.ClickedButton())
      .children(h.props.label)
})
