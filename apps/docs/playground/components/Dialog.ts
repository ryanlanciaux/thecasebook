import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Dialog } from "@effect/ui-kit"
import { Schema } from "effect"

export const DialogDemoProps = Schema.Struct({
  trigger: Schema.String,
  title: Schema.String,
  description: Schema.String
})

export const DialogDemoMessage = UiSchema.TaggedEnum({ RequestedOpenDialog: {}, RequestedCloseDialog: {} })

/** A ui-kit `Dialog` whose open state lives in the Model. */
export const DialogDemo = Html.component({
  name: "Dialog",
  props: DialogDemoProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: DialogDemoMessage
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenDialog: ($) => $.evolve({ open: true }),
    RequestedCloseDialog: ($) => $.evolve({ open: false })
  },
  view: (h, model) =>
    Dialog(h, {
      props: { open: model.open },
      onEmit: {
        RequestedOpen: () => DialogDemoMessage.RequestedOpenDialog(),
        RequestedClose: () => DialogDemoMessage.RequestedCloseDialog(),
        Settled: () => undefined
      },
      view: (dialog) =>
        h.div.class("stack").children(
          dialog.trigger(h.button).class("btn", "btn-secondary").children(h.props.trigger),
          dialog.portal(h.dialog)?.children(
            dialog.backdrop(h.div.class("backdrop")),
            dialog.viewport(h.div.class("viewport")).children(
              dialog.popup(h.div.class("popup")).children(
                dialog.title(h.h2.class("popup-title")).children(h.props.title),
                dialog.description(h.p.class("popup-text")).children(h.props.description),
                dialog.close(h.button).class("btn", "btn-primary").children("Close")
              )
            )
          )
        )
    })
})
