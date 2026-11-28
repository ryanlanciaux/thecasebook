import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { ThemeSelect } from "./ThemeSelect.ts"

export const ThemeSelectCases = Thecasebook.meta(
  Case.make(ThemeSelect, {
    closed: { props: { label: "Theme", disabled: false } },
    open: { props: { label: "Theme", disabled: false }, model: { open: true, value: "dark" } },
    disabled: { props: { label: "Theme", disabled: true }, model: { open: false, value: "light" } }
  }),
  { group: "Inputs", title: "Theme select" }
)
