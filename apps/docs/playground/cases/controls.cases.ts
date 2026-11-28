import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { ButtonDemo } from "../components/Button.ts"
import { CheckboxDemo } from "../components/Checkbox.ts"
import { DialogDemo } from "../components/Dialog.ts"
import { InputDemo, InputDemoMessage } from "../components/Input.ts"

export const ButtonCases = Thecasebook.meta(
  Case.make(ButtonDemo, {
    primary: { props: { label: "Save changes", variant: "primary", disabled: false } },
    secondary: { props: { label: "Cancel", variant: "secondary", disabled: false } },
    danger: { props: { label: "Delete project", variant: "danger", disabled: false } },
    disabled: { props: { label: "Save changes", variant: "primary", disabled: true } }
  }),
  { group: "ui-kit", title: "Button" }
)

export const InputCases = Thecasebook.meta(
  Case.make(InputDemo, {
    empty: { props: { label: "Name", placeholder: "Ada Lovelace", disabled: false } },
    filled: { props: { label: "Name", placeholder: "Ada Lovelace", disabled: false }, model: { value: "Grace Hopper" } },
    typed: {
      props: { label: "Name", placeholder: "Ada Lovelace", disabled: false },
      messages: [InputDemoMessage.UpdatedValue({ value: "Edsger" })]
    },
    disabled: { props: { label: "Name", placeholder: "Ada Lovelace", disabled: true }, model: { value: "Read only for now" } }
  }),
  { group: "ui-kit", title: "Input" }
)

export const CheckboxCases = Thecasebook.meta(
  Case.make(CheckboxDemo, {
    unchecked: { props: { label: "Send me the release notes", disabled: false } },
    checked: { props: { label: "Send me the release notes", disabled: false }, model: { checked: true } },
    disabled: { props: { label: "Send me the release notes", disabled: true }, model: { checked: true } }
  }),
  { group: "ui-kit", title: "Checkbox" }
)

export const DialogCases = Thecasebook.meta(
  Case.make(DialogDemo, {
    closed: { props: { trigger: "Delete project", title: "Delete this project?", description: "The project and its cases are removed from the list." } },
    open: {
      props: { trigger: "Delete project", title: "Delete this project?", description: "The project and its cases are removed from the list." },
      model: { open: true }
    }
  }),
  { group: "ui-kit", title: "Dialog", layout: "padded" }
)
