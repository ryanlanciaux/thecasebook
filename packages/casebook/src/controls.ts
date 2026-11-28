/**
 * Derives a form from a Schema by walking its AST, for the Controls and
 * Model tabs. The form edits the value's JSON encoding (the one
 * `Schema.toCodecJson` gives), and the frame decodes the result with the
 * Schema, so the Schema always has the last word.
 */
import { Schema, SchemaAST } from "effect"

export type Json = null | boolean | number | string | ReadonlyArray<Json> | { readonly [key: string]: Json }

export type LiteralValue = string | number | boolean | null

export interface Option {
  readonly label: string
  readonly value: LiteralValue
}

export interface Field {
  readonly name: string
  readonly optional: boolean
  readonly description: string | undefined
  readonly control: Control
}

export type Control =
  | { readonly _tag: "Text" }
  | { readonly _tag: "Number" }
  | { readonly _tag: "Switch" }
  | { readonly _tag: "Select"; readonly options: ReadonlyArray<Option> }
  | { readonly _tag: "Fixed"; readonly value: LiteralValue }
  | { readonly _tag: "Struct"; readonly fields: ReadonlyArray<Field> }
  | { readonly _tag: "Nullable"; readonly inner: Control }
  | { readonly _tag: "Json"; readonly type: string }

const json = (ast: SchemaAST.AST): Control => ({ _tag: "Json", type: typeName(ast) })

const typeName = (ast: SchemaAST.AST): string => {
  const named = SchemaAST.resolveIdentifier(ast) ?? SchemaAST.resolveTitle(ast)
  if (named !== undefined) return named
  switch (ast._tag) {
    case "Arrays":
      return "array"
    case "Objects":
      return "record"
    case "Union":
      return "union"
    case "Declaration":
      return "value"
    default:
      return ast._tag.toLowerCase()
  }
}

const isEmpty = (ast: SchemaAST.AST) => ast._tag === "Null" || ast._tag === "Undefined" || ast._tag === "Void"

const flatten = (ast: SchemaAST.AST): ReadonlyArray<SchemaAST.AST> =>
  ast._tag === "Union" ? ast.types.flatMap(flatten) : [ast]

const literalOf = (ast: SchemaAST.AST): ReadonlyArray<LiteralValue> | undefined => {
  switch (ast._tag) {
    case "Literal":
      return typeof ast.literal === "bigint" ? undefined : [ast.literal]
    case "Boolean":
      return [true, false]
    case "Enum":
      return ast.enums.map(([, value]) => value)
    default:
      return undefined
  }
}

const label = (value: LiteralValue): string => (value === null ? "null" : String(value))

const fromUnion = (ast: SchemaAST.Union): Control => {
  const members = flatten(ast)
  const empty = members.filter(isEmpty)
  const rest = members.filter((member) => !isEmpty(member))
  if (rest.length === 0) return { _tag: "Fixed", value: null }
  const literals = rest.map(literalOf)
  if (literals.every((values) => values !== undefined)) {
    const values = [...new Set(literals.flat())]
    if (empty.length === 0 && values.length === 1) return { _tag: "Fixed", value: values[0]! }
    const options = values.map((value) => ({ label: label(value), value }))
    return {
      _tag: "Select",
      options: empty.length > 0 && !values.includes(null)
        ? [...options, { label: empty.some((e) => e._tag === "Null") ? "null" : "undefined", value: null }]
        : options
    }
  }
  if (rest.length === 1 && empty.length > 0) return { _tag: "Nullable", inner: derive(rest[0]!) }
  if (rest.length === 1) return derive(rest[0]!)
  return json(ast)
}

const fromObjects = (ast: SchemaAST.Objects): Control => {
  if (ast.indexSignatures.length > 0) return json(ast)
  const fields: Array<Field> = []
  for (const property of ast.propertySignatures) {
    if (typeof property.name !== "string") return json(ast)
    const optional = SchemaAST.isOptional(property.type)
    // An optional key's type carries `undefined`. Leaving the key out is
    // how the form unsets it, so the control is for the rest.
    const type = optional && property.type._tag === "Union"
      ? withoutUndefined(property.type)
      : property.type
    fields.push({
      name: property.name,
      optional,
      description: SchemaAST.resolveDescription(property.type),
      control: derive(type)
    })
  }
  return { _tag: "Struct", fields }
}

// The members left once `undefined` is dropped: one node, or a union of them.
const withoutUndefined = (ast: SchemaAST.Union): SchemaAST.AST => {
  const kept = flatten(ast).filter((member) => member._tag !== "Undefined")
  return kept.length === 1 ? kept[0]! : new SchemaAST.Union(kept)
}

/** The control for a type-side AST node. */
export const derive = (ast: SchemaAST.AST): Control => {
  switch (ast._tag) {
    case "String":
    case "TemplateLiteral":
      return { _tag: "Text" }
    case "Number":
      return { _tag: "Number" }
    case "Boolean":
      return { _tag: "Switch" }
    case "Literal":
      return typeof ast.literal === "bigint" ? json(ast) : { _tag: "Fixed", value: ast.literal }
    case "Null":
      return { _tag: "Fixed", value: null }
    case "Enum":
      return { _tag: "Select", options: ast.enums.map(([name, value]) => ({ label: name, value })) }
    case "Union":
      return fromUnion(ast)
    case "Objects":
      return fromObjects(ast)
    default:
      return json(ast)
  }
}

/** The control for a Schema's decoded type. */
export const controlFor = (schema: Schema.Top): Control => derive(SchemaAST.toType(schema.ast))

/** A starting value for a control, used when the form turns a field on. */
export const defaultValue = (control: Control): Json => {
  switch (control._tag) {
    case "Text":
      return ""
    case "Number":
      return 0
    case "Switch":
      return false
    case "Select":
      return control.options[0]?.value ?? null
    case "Fixed":
      return control.value
    case "Nullable":
      return null
    case "Json":
      return null
    case "Struct": {
      const out: Record<string, Json> = {}
      for (const field of control.fields) if (!field.optional) out[field.name] = defaultValue(field.control)
      return out
    }
  }
}

/** Marks a key to remove in `setIn`. */
export const remove: unique symbol = Symbol.for("thecasebook/controls/remove") as never

/** Returns `doc` with the value at `path` replaced, or removed with `remove`. */
export const setIn = (doc: Json, path: ReadonlyArray<string>, value: Json | typeof remove): Json => {
  if (path.length === 0) return value === remove ? null : value
  const [head, ...tail] = path as [string, ...Array<string>]
  const base: Record<string, Json> = typeof doc === "object" && doc !== null && !Array.isArray(doc)
    ? { ...(doc as Record<string, Json>) }
    : {}
  if (tail.length === 0 && value === remove) {
    delete base[head]
    return base
  }
  base[head] = setIn(base[head] ?? null, tail, value)
  return base
}

/** The value at `path` in `doc`, or `undefined` when a key is missing. */
export const getIn = (doc: Json | undefined, path: ReadonlyArray<string>): Json | undefined => {
  let current: Json | undefined = doc
  for (const key of path) {
    if (typeof current !== "object" || current === null || Array.isArray(current)) return undefined
    current = (current as Record<string, Json>)[key]
  }
  return current
}
