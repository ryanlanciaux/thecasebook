import { Case } from "@effect/ui/testing"
import { Casebook } from "casebook"
import { Button } from "./Button.ts"

export const ButtonCases = Casebook.meta(
  Case.make(Button, {
    primary: { props: { label: "Save changes", variant: "primary", disabled: false } },
    secondary: { props: { label: "Cancel", variant: "secondary", disabled: false } },
    danger: { props: { label: "Delete project", variant: "danger", size: "lg", disabled: false } },
    disabled: { props: { label: "Save changes", variant: "primary", disabled: true } }
  }),
  { group: "Basics" }
)
