import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Button } from "../components/Button.ts"
import { ProfileForm } from "../components/ProfileForm.ts"
import { ThemeSelect } from "../components/ThemeSelect.ts"
import { SearchPanel } from "../search/SearchPanel.ts"

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.class("space-y-8").children(
      h.section.class("flex flex-wrap gap-3").children(
        Button(h, { key: "save", props: { label: "Save", variant: "primary", disabled: false } }),
        Button(h, { key: "cancel", props: { label: "Cancel", variant: "secondary", disabled: false } }),
        Button(h, { key: "off", props: { label: "Disabled", variant: "primary", disabled: true } })
      ),
      ThemeSelect(h, { props: { label: "Theme", disabled: false } }),
      SearchPanel(h, { props: { placeholder: "Search the docs" } }),
      ProfileForm(h, {
        props: {
          name: "Ada Lovelace",
          age: 36,
          subscribed: true,
          plan: "pro",
          address: { city: "London", zip: "W1" },
          bio: null,
          tags: ["math"]
        }
      })
    )
})
