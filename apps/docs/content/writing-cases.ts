import { box, c, code, list, playground, table } from "../site/html.ts"
import { type Page } from "../site/pages.ts"

export const writingCases: Page = {
  slug: "writing-cases",
  title: "Writing cases",
  glyph: "Case",
  summary: "Case.make, Thecasebook.meta, wrappers for components that need a provider, and effect-machine components.",
  sections: [
    ["case-make", "case.make"],
    ["metadata", "metadata"],
    ["wrappers", "providers"],
    ["machines", "machines"],
    ["this-site", "cases on this site"]
  ],
  body: [
    box(
      "Case.make",
      `<p>A case module exports what ${c("Case.make")} returns. ${c("Thecasebook.meta")} attaches optional metadata and returns the same record, so tests can keep using it.</p>` +
        code(`
import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { Button } from "./Button.ts"

export const ButtonCases = Thecasebook.meta(
  Case.make(Button, {
    primary: { props: { label: "Save", variant: "primary", disabled: false } },
    disabled: { props: { label: "Save", variant: "primary", disabled: true } }
  }),
  { group: "Basics", title: "Button" }
)`) +
        `<p>Each key is a case. A case sets ${c("props")} and can also set a starting ${c("model")} or a list of ${c("messages")} to send after it mounts.</p>`,
      "case-make"
    ),
    box(
      "Metadata",
      table(
        ["Field", "Does"],
        [
          [`${c("title")}, ${c("group")}`, "Where the component shows in the sidebar. A component shows once: when its cases are spread over several records, the first record that sets group or title decides."],
          [c("layout"), `${c("centered")} (the default), ${c("padded")} (top left with space around it) or ${c("fullscreen")} (for pages).`],
          [c("controls"), `${c('{ hide: ["field"] }')}: props the Controls tab leaves out.`],
          [c("wrap"), "Providers to mount around the case."],
          [c("machine"), "The effect-machine definition behind the Model."]
        ]
      ),
      "metadata"
    ),
    box(
      "Components that need a provider",
      `<p>A component that reads shared state needs its owner mounted above it. Define the providers once with ${c("Thecasebook.wrapper")} and call ${c("child()")} where the case's component goes.</p>` +
        code(`
const InSession = Thecasebook.wrapper("InSession", (h, child) =>
  SessionProvider(h, { props: { user: ada }, view: () => child() }))

export const AccountPageCases = Thecasebook.meta(
  Case.make(AccountPage, {
    billing: { props: {}, model: { tab: "billing", confirmingSignOut: false } },
    viaMessages: { props: {}, messages: [AccountPageMessage.ClickedTab({ tab: "billing" })] }
  }),
  { wrap: InSession }
)`) +
        `<p>The case's ${c("model")} and ${c("messages")} apply to the case's component, not to the wrapper. ${c("Case.model")} only applies to a root, so thecasebook starts the nested component from its Model by hydrating the wrapper with a per-path state. ${c("docs/spike-nested-model.md")} in the repo explains how.</p>`,
      "wrappers"
    ),
    box(
      "Components driven by effect-machine",
      `<p>When the Model is an effect-machine snapshot, pass the machine from ${c("thecasebook/machine")}. It is a separate entry, so apps without effect-machine never load it.</p>` +
        code(`
import { ThecasebookMachine } from "thecasebook/machine"

export const SearchPanelCases = Thecasebook.meta(Case.make(SearchPanel, { ... }), {
  machine: ThecasebookMachine.describe(searchMachine)
})`) +
        `<p>If the Model holds the snapshot in a field, pass ${c("ThecasebookMachine.describe(machine, { snapshot: (model) => model.machine })")}.</p>`,
      "machines"
    ),
    box(
      "Cases on this site",
      `<p>The playground on these pages runs four components built with ${c("@effect/ui-kit")}: Button, Input, Checkbox and Dialog. Their sources are in ${c("apps/docs/playground")} in the repo. Here is Input, opened on a case that sends a message after it mounts.</p>` +
        playground("Input/typed", { height: 440, query: "tab=model" }) +
        list([
          `Button: primary, secondary, danger and disabled.`,
          `Input: empty, filled, typed and disabled.`,
          `Checkbox: unchecked, checked and disabled.`,
          `Dialog: closed and open.`
        ]),
      "this-site"
    )
  ].join("\n")
}
