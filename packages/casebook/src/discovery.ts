/**
 * Finds the cases in loaded case modules: every `Case` exported directly, or
 * as a value of an exported record (what `Case.make` returns), as the
 * upstream workbench does.
 */
import { Case } from "@effect/ui/testing"
import { metaOf, type Meta } from "./index.ts"

export interface Entry {
  /** `<Component>/<key>`, the case's own name. */
  readonly id: string
  readonly component: string
  readonly key: string
  readonly file: string
  readonly case: Case.Case<any, unknown>
  readonly meta: Meta
}

export interface Discovered {
  readonly entries: ReadonlyArray<Entry>
  readonly problems: ReadonlyArray<string>
}

/** Collects the cases from module namespaces keyed by file path. */
export const discover = (modules: ReadonlyArray<{ readonly file: string; readonly exports: unknown }>): Discovered => {
  const byId = new Map<string, Entry>()
  const problems: Array<string> = []
  const add = (file: string, value: Case.Case<any, unknown>, meta: Meta) => {
    const at = value.name.indexOf("/")
    const component = at < 0 ? value.name : value.name.slice(0, at)
    const key = at < 0 ? "" : value.name.slice(at + 1)
    const existing = byId.get(value.name)
    if (existing !== undefined) {
      if (existing.case !== value) problems.push(`${value.name} is defined in ${existing.file} and in ${file}. Keeping the first.`)
      return
    }
    byId.set(value.name, { id: value.name, component, key, file, case: value, meta })
  }
  for (const { file, exports } of modules) {
    if (typeof exports !== "object" || exports === null) continue
    for (const value of Object.values(exports)) {
      if (Case.isCase(value)) add(file, value, {})
      else if (typeof value === "object" && value !== null) {
        const meta = metaOf(value) ?? {}
        for (const inner of Object.values(value)) if (Case.isCase(inner)) add(file, inner, meta)
      }
    }
  }
  // A component shows once in the sidebar: its group and title come from
  // the first of its case records that sets them.
  const shared = new Map<string, { group: string | undefined; title: string | undefined }>()
  for (const entry of byId.values()) {
    const seen = shared.get(entry.component) ?? { group: undefined, title: undefined }
    seen.group ??= entry.meta.group
    seen.title ??= entry.meta.title
    shared.set(entry.component, seen)
  }
  for (const [id, entry] of byId) {
    const { group, title } = shared.get(entry.component)!
    if (group !== entry.meta.group || title !== entry.meta.title) {
      byId.set(id, { ...entry, meta: { ...entry.meta, group, title } })
    }
  }
  // Sorted by group and component. Within a component, cases keep the order
  // they were written in.
  const entries = [...byId.values()].sort((a, b) =>
    (a.meta.group ?? "").localeCompare(b.meta.group ?? "") || a.component.localeCompare(b.component)
  )
  return { entries, problems }
}

/** The sidebar label for a component's cases. */
export const titleOf = (entry: Entry): string => entry.meta.title ?? entry.component

export const defaultGroup = "Components"
