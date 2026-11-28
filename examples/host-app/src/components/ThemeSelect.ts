import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Select } from "@effect/ui-kit"
import { Schema } from "effect"

export const ThemeSelectProps = Schema.Struct({
  label: Schema.String,
  disabled: Schema.Boolean
})

export const ThemeSelectMessage = UiSchema.TaggedEnum({
  RequestedOpenSelect: {},
  RequestedCloseSelect: {},
  PickedSelectChoice: { value: Schema.String }
})

export const ThemeSelectModel = Schema.Struct({
  open: Schema.Boolean,
  value: Schema.String
})

const choices = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" }
]

export const ThemeSelect = Html.component({
  name: "ThemeSelect",
  props: ThemeSelectProps,
  model: ThemeSelectModel,
  message: ThemeSelectMessage
}).make({
  init: () => ({ open: false, value: "system" }),
  update: {
    RequestedOpenSelect: ($) => $.evolve({ open: true }),
    RequestedCloseSelect: ($) => $.evolve({ open: false }),
    PickedSelectChoice: ($, { value }) => $.evolve({ value, open: false })
  },
  view: (h, model) =>
    Select(h, {
      props: { open: model.open, value: model.value, items: choices, disabled: h.props.disabled, topLayer: false },
      onEmit: {
        RequestedOpen: () => ThemeSelectMessage.RequestedOpenSelect(),
        RequestedClose: () => ThemeSelectMessage.RequestedCloseSelect(),
        Picked: ({ value }) => ThemeSelectMessage.PickedSelectChoice({ value: String(value) }),
        Settled: () => undefined
      },
      view: (select) =>
        h.div.class("relative inline-flex flex-col gap-1.5 w-56").children(
          select.label(h.div).class("text-sm font-medium text-muted-foreground").children(h.props.label),
          select.trigger(h.button).class(
            "flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm data-[disabled]:opacity-50"
          ).children(select.value(h.span), select.icon(h.span).class("text-muted-foreground").children("▾")),
          select.positioner(h.div).class("z-10 w-56").children(
            select.popup(h.div).class("mt-1 rounded-md border border-border bg-card p-1 shadow-lg").children(
              choices.map(({ label, value }) =>
                select.item({ element: h.div, value }).class(
                  "flex items-center justify-between rounded px-2 py-1.5 text-sm cursor-default data-[highlighted]:bg-muted"
                ).children(
                  select.itemText(h.div).children(label),
                  select.itemIndicator({ element: h.span, value })?.children("✓")
                )
              )
            )
          )
        )
    })
})
