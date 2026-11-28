import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { SessionProvider } from "../session/SessionProvider.ts"
import { AccountPage, AccountPageMessage } from "./AccountPage.ts"

// AccountPage reads SessionProvider, so its cases mount one around it.
const InSession = Thecasebook.wrapper("InSession", (h, child) =>
  SessionProvider(h, { props: { user: { name: "Ada Lovelace", plan: "pro" } }, view: () => child() }))

export const AccountPageCases = Thecasebook.meta(
  Case.make(AccountPage, {
    overview: { props: {} },
    billing: { props: {}, model: { tab: "billing", confirmingSignOut: false } },
    confirmSignOut: { props: {}, model: { tab: "security", confirmingSignOut: true } },
    viaMessages: { props: {}, messages: [AccountPageMessage.ClickedTab({ tab: "billing" }), AccountPageMessage.ClickedSignOut()] }
  }),
  { group: "Pages", title: "Account page", wrap: InSession, layout: "fullscreen" }
)
