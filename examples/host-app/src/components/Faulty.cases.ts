import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { Faulty } from "./Faulty.ts"

// Cases that fail on purpose, so the Problems tab has something to show.
export const FaultyCases = Thecasebook.meta(
  Case.make(Faulty, {
    working: { props: { failInView: false } },
    failsInView: { props: { failInView: true } }
  }),
  { group: "Problems demo" }
)
