import { Html } from "@effect/ui/html"
import { Case } from "@effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { discover } from "../src/discovery.ts"
import { Thecasebook } from "../src/index.ts"

const Badge = Html.component({ name: "Badge", props: Schema.Struct({ text: Schema.String }), model: Schema.Null, message: Schema.Never })
  .make({ init: () => null, update: ($) => $.model, view: (h) => h.span(h.props.text) })

const Chip = Html.component({ name: "Chip", model: Schema.Null, message: Schema.Never })
  .make({ init: () => null, update: ($) => $.model, view: (h) => h.span("chip") })

describe("discover", () => {
  it("finds cases in records and as direct exports, with metadata", () => {
    const BadgeCases = Thecasebook.meta(Case.make(Badge, { short: { props: { text: "a" } }, long: { props: { text: "a long one" } } }), {
      group: "Basics",
      title: "Badge"
    })
    const lone = Case.make(Chip, { plain: {} }).plain
    const found = discover([
      { file: "/src/Badge.cases.ts", exports: { BadgeCases, helper: 42 } },
      { file: "/src/Chip.cases.ts", exports: { lone } }
    ])
    expect(found.problems).toEqual([])
    expect(found.entries.map((e) => [e.id, e.component, e.key, e.meta.group ?? null, e.file])).toEqual([
      ["Chip/plain", "Chip", "plain", null, "/src/Chip.cases.ts"],
      ["Badge/short", "Badge", "short", "Basics", "/src/Badge.cases.ts"],
      ["Badge/long", "Badge", "long", "Basics", "/src/Badge.cases.ts"]
    ])
  })

  it("reports a name defined twice", () => {
    const a = Case.make(Chip, { x: {} })
    const b = Case.make(Chip, { x: {} })
    const found = discover([{ file: "/a.ts", exports: { a } }, { file: "/b.ts", exports: { b } }])
    expect(found.entries).toHaveLength(1)
    expect(found.problems[0]).toContain("Chip/x is defined in /a.ts and in /b.ts")
  })

  it("gives a component one group and title, from its first record that sets them", () => {
    const first = Thecasebook.meta(Case.make(Chip, { a: {} }), { group: "Basics", title: "Chip" })
    const second = Thecasebook.meta(Case.make(Chip, { b: {} }), { group: "Elsewhere" })
    const found = discover([{ file: "/a.ts", exports: { first } }, { file: "/b.ts", exports: { second } }])
    expect(found.entries.map((e) => [e.id, e.meta.group, e.meta.title])).toEqual([
      ["Chip/a", "Basics", "Chip"],
      ["Chip/b", "Basics", "Chip"]
    ])
  })

  it("keeps metadata off the record's enumerable keys", () => {
    const cases = Thecasebook.meta(Case.make(Chip, { x: {} }), { group: "G" })
    expect(Object.keys(cases)).toEqual(["x"])
    expect(Thecasebook.metaOf(cases)).toEqual({ group: "G" })
  })
})
