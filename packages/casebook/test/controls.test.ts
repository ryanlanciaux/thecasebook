import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { controlFor, defaultValue, getIn, remove, setIn } from "../src/controls.ts"

describe("controlFor", () => {
  it("maps primitives", () => {
    expect(controlFor(Schema.String)).toEqual({ _tag: "Text" })
    expect(controlFor(Schema.Number)).toEqual({ _tag: "Number" })
    expect(controlFor(Schema.Boolean)).toEqual({ _tag: "Switch" })
    expect(controlFor(Schema.Literal("only"))).toEqual({ _tag: "Fixed", value: "only" })
  })

  it("maps a literal union to a select", () => {
    expect(controlFor(Schema.Literals(["sm", "md", "lg"]))).toEqual({
      _tag: "Select",
      options: [
        { label: "sm", value: "sm" },
        { label: "md", value: "md" },
        { label: "lg", value: "lg" }
      ]
    })
  })

  it("adds a null option to a nullable literal union", () => {
    const control = controlFor(Schema.NullOr(Schema.Literals(["a", "b"])))
    expect(control).toEqual({
      _tag: "Select",
      options: [{ label: "a", value: "a" }, { label: "b", value: "b" }, { label: "null", value: null }]
    })
  })

  it("wraps nullable and undefined-able values", () => {
    expect(controlFor(Schema.NullOr(Schema.String))).toEqual({ _tag: "Nullable", inner: { _tag: "Text" } })
    expect(controlFor(Schema.UndefinedOr(Schema.Number))).toEqual({ _tag: "Nullable", inner: { _tag: "Number" } })
  })

  it("walks structs, marking optional keys", () => {
    const control = controlFor(Schema.Struct({
      name: Schema.String,
      nickname: Schema.optional(Schema.String),
      exact: Schema.optionalKey(Schema.Boolean),
      address: Schema.Struct({ city: Schema.String, zip: Schema.String.annotate({ description: "Postal code" }) })
    }))
    expect(control).toEqual({
      _tag: "Struct",
      fields: [
        { name: "name", optional: false, description: undefined, control: { _tag: "Text" } },
        { name: "nickname", optional: true, description: undefined, control: { _tag: "Text" } },
        { name: "exact", optional: true, description: undefined, control: { _tag: "Switch" } },
        {
          name: "address",
          optional: false,
          description: undefined,
          control: {
            _tag: "Struct",
            fields: [
              { name: "city", optional: false, description: undefined, control: { _tag: "Text" } },
              { name: "zip", optional: false, description: "Postal code", control: { _tag: "Text" } }
            ]
          }
        }
      ]
    })
  })

  it("falls back to JSON for anything else", () => {
    expect(controlFor(Schema.Array(Schema.String))._tag).toBe("Json")
    expect(controlFor(Schema.Date)._tag).toBe("Json")
    expect(controlFor(Schema.Record(Schema.String, Schema.Number))._tag).toBe("Json")
    expect(controlFor(Schema.Union([Schema.Struct({ a: Schema.String }), Schema.Struct({ b: Schema.Number })]))._tag).toBe("Json")
  })
})

describe("form values", () => {
  it("sets, removes and reads nested values", () => {
    const doc = { name: "Ada", address: { city: "London" } }
    expect(setIn(doc, ["address", "city"], "Paris")).toEqual({ name: "Ada", address: { city: "Paris" } })
    expect(setIn(doc, ["name"], remove)).toEqual({ address: { city: "London" } })
    expect(doc).toEqual({ name: "Ada", address: { city: "London" } })
    expect(getIn(doc, ["address", "city"])).toBe("London")
    expect(getIn(doc, ["address", "zip"])).toBe(undefined)
  })

  it("gives defaults for required struct fields", () => {
    const control = controlFor(Schema.Struct({ a: Schema.String, b: Schema.optional(Schema.Number), c: Schema.Boolean }))
    expect(defaultValue(control)).toEqual({ a: "", c: false })
  })
})
