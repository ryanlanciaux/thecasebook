import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"

export const User = Schema.Struct({ name: Schema.String, plan: Schema.Literals(["free", "pro", "team"]) })
export type User = typeof User.Type

export const SessionProviderMessage = UiSchema.TaggedEnum({ RequestedSignOut: {} })

export const SessionProviderProps = Schema.Struct({ user: Schema.NullOr(User) })

/** Owns who is signed in and shares it with every component inside it. */
export const SessionProvider = Html.component({
  name: "SessionProvider",
  props: SessionProviderProps,
  model: Schema.Struct({ signedOut: Schema.Boolean }),
  message: SessionProviderMessage,
  shares: {
    value: ({ model, props }) => ({ user: model.signedOut ? null : props.user }),
    schema: Schema.Struct({ user: Schema.NullOr(User) }),
    receives: ["RequestedSignOut"]
  }
}).make({
  init: () => ({ signedOut: false }),
  update: { RequestedSignOut: ($) => $.evolve({ signedOut: true }) }
})
