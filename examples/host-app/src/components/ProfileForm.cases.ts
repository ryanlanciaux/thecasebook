import { Case } from "@effect/ui/testing"
import { Thecasebook } from "thecasebook"
import { ProfileForm } from "./ProfileForm.ts"

const ada = {
  name: "Ada Lovelace",
  age: 36,
  subscribed: true,
  plan: "pro",
  address: { city: "London", zip: "W1" },
  bio: "Wrote the first program.",
  tags: ["math", "engines"]
} as const

export const ProfileFormCases = Thecasebook.meta(
  Case.make(ProfileForm, {
    filled: { props: ada },
    minimal: {
      props: { name: "New user", age: 0, subscribed: false, plan: "free", address: { city: "", zip: "" }, bio: null, tags: [] }
    },
    withNickname: { props: { ...ada, nickname: "Countess" } },
    submitted: { props: ada, model: { note: "Looks good", submitted: true } }
  }),
  { group: "Inputs", title: "Profile form" }
)
