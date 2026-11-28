import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"

export const Plan = Schema.Literals(["free", "pro", "team"])

export const ProfileFormProps = Schema.Struct({
  name: Schema.String,
  age: Schema.Number,
  subscribed: Schema.Boolean,
  plan: Plan,
  address: Schema.Struct({ city: Schema.String, zip: Schema.String }),
  nickname: Schema.optional(Schema.String),
  bio: Schema.NullOr(Schema.String),
  tags: Schema.Array(Schema.String)
})

export const ProfileFormMessage = UiSchema.TaggedEnum({
  UpdatedNote: { note: Schema.String },
  ClickedSubmit: {}
})

export const ProfileFormModel = Schema.Struct({
  note: Schema.String,
  submitted: Schema.Boolean
})

const Row = <M>(h: Html.H<M>, label: string, value: string) =>
  h.div.class("flex justify-between gap-4 border-b border-border py-1.5 text-sm").children(
    h.span.class("text-muted-foreground").children(label),
    h.span.attr("data-field", label).class("font-medium").children(value)
  )

export const ProfileForm = Html.component({
  name: "ProfileForm",
  props: ProfileFormProps,
  model: ProfileFormModel,
  message: ProfileFormMessage
}).make({
  init: () => ({ note: "", submitted: false }),
  update: {
    UpdatedNote: ($, { note }) => $.evolve({ note, submitted: false }),
    ClickedSubmit: ($) => $.evolve({ submitted: true })
  },
  view: (h, model) =>
    h.form.class("w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-sm").children(
      h.h2.class("mb-3 text-lg font-semibold").children(
        h.props.nickname === undefined ? h.props.name : `${h.props.name} (${h.props.nickname})`
      ),
      Row(h, "Age", String(h.props.age)),
      Row(h, "Plan", h.props.plan),
      Row(h, "Newsletter", h.props.subscribed ? "Subscribed" : "Not subscribed"),
      Row(h, "City", `${h.props.address.city} ${h.props.address.zip}`),
      Row(h, "Bio", h.props.bio ?? "No bio"),
      Row(h, "Tags", h.props.tags.length === 0 ? "None" : h.props.tags.join(", ")),
      h.label.class("mt-4 block text-sm font-medium").children(
        "Note",
        h.input
          .class("mt-1 block w-full rounded-md border border-border bg-background px-3 py-2")
          .prop("value", model.note)
          .on("input", ({ value }) => ProfileFormMessage.UpdatedNote({ note: value }))
      ),
      h.button
        .attr("type", "button")
        .class("mt-4 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground")
        .on("click", ProfileFormMessage.ClickedSubmit())
        .children(model.submitted ? "Saved" : "Save profile")
    )
})
