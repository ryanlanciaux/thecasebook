import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { ThecasebookMachine } from "thecasebook/machine"
import { Effect } from "effect"
import { RunSearch, SearchPanelMessage, SearchPanelNoDeps } from "./SearchPanel.ts"
import { SearchEvent, searchMachine, snapshotAfter } from "./searchMachine.ts"

const props = { placeholder: "Search the docs" }
const pending = RunSearch.toLayer(Effect.succeed(() => Effect.never))
const instant = RunSearch.toLayer(
  Effect.succeed(({ query }) => Effect.succeed(SearchPanelMessage.SucceededRunSearch({ items: [`${query} guide`, `${query} API`] })))
)

export const SearchPanelCases = Thecasebook.meta(
  Case.make(SearchPanelNoDeps, {
    idle: { props, layer: instant },
    loading: { props, model: snapshotAfter(SearchEvent.UpdatedQuery({ draft: "layers" }), SearchEvent.SubmittedSearch()), layer: pending },
    results: {
      props,
      messages: [SearchPanelMessage.UpdatedQuery({ draft: "schema" }), SearchPanelMessage.SubmittedSearch()],
      layer: instant
    },
    failed: {
      props,
      model: snapshotAfter(
        SearchEvent.UpdatedQuery({ draft: "x" }),
        SearchEvent.SubmittedSearch(),
        SearchEvent.FailedRunSearch({ message: "The search service is offline." })
      ),
      layer: instant
    },
    // No RunSearch Layer on purpose: submitting needs a service nobody
    // provides, so the Problems tab has something to show.
    missingService: {
      props: { placeholder: "No RunSearch Layer" },
      messages: [SearchPanelMessage.UpdatedQuery({ draft: "x" }), SearchPanelMessage.SubmittedSearch()]
    }
  }),
  { group: "Search", title: "Search panel", machine: ThecasebookMachine.describe(searchMachine) }
)
