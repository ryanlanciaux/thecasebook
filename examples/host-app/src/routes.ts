import { Route } from "@effect/ui"

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Account: Route.make("/account"),
  NotFound: Route.make("/*")
})
