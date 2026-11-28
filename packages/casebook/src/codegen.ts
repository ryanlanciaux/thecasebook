/**
 * Writes a value as a TypeScript literal, for "Save as case". Plain data is
 * written as it is. A `Date` is written as `new Date(...)`. Anything else is
 * written as its JSON encoding with a comment, since it has no literal form.
 */
const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*$/

const keyOf = (key: string) => (identifier.test(key) ? key : JSON.stringify(key))

export const literal = (value: unknown, indent = ""): string => {
  const next = indent + "  "
  if (value === null) return "null"
  if (value === undefined) return "undefined"
  if (typeof value === "string") return JSON.stringify(value)
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : `Number(${JSON.stringify(String(value))})`
  if (typeof value === "boolean") return String(value)
  if (typeof value === "bigint") return `${value}n`
  if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]"
    const items = value.map((item) => literal(item, next))
    const flat = `[${items.join(", ")}]`
    return flat.length <= 60 && !flat.includes("\n") ? flat : `[\n${items.map((i) => next + i).join(",\n")}\n${indent}]`
  }
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value)
    if (proto !== Object.prototype && proto !== null) {
      return `${JSON.stringify(value)} /* a ${proto?.constructor?.name ?? "class"} instance, written as JSON */`
    }
    const entries = Object.entries(value).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return "{}"
    const items = entries.map(([k, v]) => `${keyOf(k)}: ${literal(v, next)}`)
    const flat = `{ ${items.join(", ")} }`
    return flat.length <= 60 && !flat.includes("\n") ? flat : `{\n${items.map((i) => next + i).join(",\n")}\n${indent}}`
  }
  return "undefined /* not representable */"
}

/** A `Case.make` entry, ready to paste into the record of a `*.cases.ts` file. */
export const caseEntry = (key: string, input: { readonly props: unknown; readonly model?: unknown }): string => {
  const lines = [`${keyOf(key)}: {`, `  props: ${literal(input.props, "  ")}`]
  if (input.model !== undefined) lines[1] += ","
  if (input.model !== undefined) lines.push(`  model: ${literal(input.model, "  ")}`)
  lines.push("}")
  return lines.join("\n")
}
