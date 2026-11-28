import { Case } from "@effect/ui/testing"
import { Casebook } from "casebook"
import { Faulty } from "./Faulty.ts"

// Cases that fail on purpose, so the Problems tab has something to show.
export const FaultyCases = Casebook.meta(
  Case.make(Faulty, {
    working: { props: { failInView: false } },
    failsInView: { props: { failInView: true } }
  }),
  { group: "Problems demo" }
)
