import { Router, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { AccountPage } from "./pages/AccountPage.ts"
import { HomePage } from "./pages/HomePage.ts"
import { AppRoute } from "./routes.ts"
import { SessionProvider } from "./session/SessionProvider.ts"

export const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } })

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route }))
  ],
  view: (h, { route }) =>
    SessionProvider(h, {
      props: { user: { name: "Ada Lovelace", plan: "pro" } },
      view: () =>
        h.div.class("min-h-screen").children(
          h.header.class("flex items-center gap-4 border-b border-border px-6 py-3").children(
            h.strong("Host app"),
            h.a.attr("href", AppRoute.print(AppRoute.Home())).class("text-sm underline").children("Home"),
            h.a.attr("href", AppRoute.print(AppRoute.Account())).class("text-sm underline").children("Account")
          ),
          h.main.class("p-6").children(
            AppRoute.match(route, {
              Home: (r) => HomePage(h, { key: AppRoute.printPath(r) }),
              Account: (r) => AccountPage(h, { key: AppRoute.printPath(r), props: {} }),
              NotFound: () => h.p("Page not found.")
            })
          )
        )
    })
})
