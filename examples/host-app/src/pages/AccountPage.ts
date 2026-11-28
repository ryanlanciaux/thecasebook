import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { SessionProvider } from "../session/SessionProvider.ts"

export const AccountTab = Schema.Literals(["overview", "billing", "security"])

export const AccountPageMessage = UiSchema.TaggedEnum({
  ClickedTab: { tab: AccountTab },
  ClickedSignOut: {},
  RequestedSignOut: {}
})

export const AccountPageModel = Schema.Struct({ tab: AccountTab, confirmingSignOut: Schema.Boolean })

export const AccountPage = Html.component({
  name: "AccountPage",
  props: Schema.Struct({ initialTab: Schema.optional(AccountTab) }),
  model: AccountPageModel,
  message: AccountPageMessage,
  reads: { provider: SessionProvider }
}).make({
  init: ($) => ({ tab: $.props.initialTab ?? "overview", confirmingSignOut: false }),
  update: {
    ClickedTab: ($, { tab }) => $.evolve({ tab, confirmingSignOut: false }),
    ClickedSignOut: ($) => $.evolve({ confirmingSignOut: true }),
    RequestedSignOut: ($, message) => $.evolve({ confirmingSignOut: false }).send(SessionProvider, message)
  },
  view: (h, model) => {
    const user = h.reads.provider.user
    const tabs = ["overview", "billing", "security"] as const
    return h.section.class("w-full max-w-lg rounded-lg border border-border bg-card p-5 shadow-sm").children(
      h.h1.class("text-xl font-semibold").children(user === null ? "Signed out" : `Account of ${user.name}`),
      user === null
        ? h.p.class("mt-2 text-sm text-muted-foreground").children("Sign in to see your account.")
        : h.div(
          h.nav.class("mt-4 flex gap-1 border-b border-border").attr("role", "tablist").children(
            tabs.map((tab) =>
              h.button
                .key(tab)
                .attr("type", "button")
                .attr("role", "tab")
                .attr("aria-selected", model.tab === tab ? "true" : "false")
                .class(
                  "-mb-px border-b-2 px-3 py-2 text-sm capitalize",
                  model.tab === tab ? "border-primary font-medium" : "border-transparent text-muted-foreground"
                )
                .on("click", AccountPageMessage.ClickedTab({ tab }))
                .children(tab)
            )
          ),
          h.div.class("mt-4 text-sm").attr("data-tab", model.tab).children(
            model.tab === "overview"
              ? h.p(`You are on the ${user.plan} plan.`)
              : model.tab === "billing"
              ? h.p(user.plan === "free" ? "No payment method on file." : "Visa ending in 4242.")
              : h.p("Two-factor authentication is on.")
          ),
          model.confirmingSignOut
            ? h.div.class("mt-4 flex items-center gap-2 text-sm").children(
              h.span("Sign out now?"),
              h.button
                .attr("type", "button")
                .class("rounded-md bg-danger px-3 py-1.5 text-white")
                .on("click", AccountPageMessage.RequestedSignOut())
                .children("Sign out")
            )
            : h.button
              .attr("type", "button")
              .class("mt-4 text-sm text-muted-foreground underline")
              .on("click", AccountPageMessage.ClickedSignOut())
              .children("Sign out")
        )
    )
  }
})
