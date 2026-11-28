import { describe, expect, it } from "vitest"
import { caseEntry, literal } from "../src/codegen.ts"

describe("codegen", () => {
  it("writes plain data as TypeScript", () => {
    expect(literal({ a: "x", "b-c": [1, true, null], d: undefined })).toBe('{ a: "x", "b-c": [1, true, null] }')
    expect(literal(new Date("2026-11-27T00:00:00.000Z"))).toBe('new Date("2026-11-27T00:00:00.000Z")')
  })

  it("writes a case entry", () => {
    expect(caseEntry("saved", { props: { label: "Save" }, model: { presses: 2 } })).toBe(
      'saved: {\n  props: { label: "Save" },\n  model: { presses: 2 }\n}'
    )
    expect(caseEntry("plain", { props: {} })).toBe("plain: {\n  props: {}\n}")
  })
})
