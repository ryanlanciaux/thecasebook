/**
 * The library an app imports in its case files. A gallery entry is an
 * Effect UI `Case`: this module only attaches optional metadata to the
 * record `Case.make` returns.
 */

/** One state node of a machine chart. */
export interface MachineNode {
  readonly path: string
  readonly key: string
  readonly type: string
  readonly parent: string | undefined
  readonly initial: string | undefined
  readonly children: ReadonlyArray<string>
}

/** One transition of a machine chart. */
export interface MachineTransition {
  readonly source: string
  readonly event: string
  readonly trigger: string
  readonly targets: ReadonlyArray<string>
}

/** A machine definition as plain data, for the Machine tab. */
export interface MachineChart {
  readonly nodes: ReadonlyArray<MachineNode>
  readonly transitions: ReadonlyArray<MachineTransition>
  readonly initial: string
}

/** What `ThecasebookMachine.describe` returns. */
export interface MachineDescriptor {
  readonly chart: () => MachineChart
  /** The paths of the active state nodes for a Model. */
  readonly active: (model: unknown) => ReadonlyArray<string>
  /** The event tags with a handler in the state a Model is in. */
  readonly enabled: (model: unknown) => ReadonlyArray<string>
}

/** Metadata for the cases of one component. */
export interface Meta {
  /** Shown in the sidebar instead of the component's name. */
  readonly title?: string | undefined
  /** The sidebar group. Cases without one go under "Components". */
  readonly group?: string | undefined
  /** The machine behind the Model, from `ThecasebookMachine.describe`. */
  readonly machine?: MachineDescriptor | undefined
  /** Providers to mount around the case, from `Thecasebook.wrapper`. */
  readonly wrap?: Wrapper | undefined
  /** Props the Controls tab leaves out, by top-level field name. */
  readonly controls?: { readonly hide?: ReadonlyArray<string> | undefined } | undefined
  /**
   * `centered` (the default) centers the case in the frame, `padded` puts it
   * at the top left with space around it, and `fullscreen` adds nothing,
   * for pages.
   */
  readonly layout?: Layout | undefined
}

/**
 * Providers to mount around a case, such as a session owner whose shared
 * value the case's component reads. Made with `wrapper`.
 */
export interface Wrapper {
  readonly "~thecasebook/Wrapper": true
  /** The name of the root component thecasebook builds around the case. */
  readonly name: string
  /**
   * Draws the providers. Call `child()` where the case's component goes,
   * inside the owner's view closure.
   */
  readonly wrap: (h: any, child: () => any) => any
}

/**
 * Defines providers to mount around a case. thecasebook builds a root
 * component named `name` whose view is `wrap`, and places the case's
 * component where `wrap` calls `child()`. The case's `model` and `messages`
 * still apply to the case's component, not to the wrapper (see
 * docs/spike-nested-model.md for how).
 *
 * ```ts
 * const InSession = Thecasebook.wrapper("InSession", (h, child) =>
 *   SessionProvider(h, { props: { user: ada }, view: () => child() }))
 *
 * export const AccountPageCases = Thecasebook.meta(Case.make(AccountPage, { ... }), { wrap: InSession })
 * ```
 */
export const wrapper = (name: string, wrap: (h: any, child: () => any) => any): Wrapper => ({
  "~thecasebook/Wrapper": true,
  name,
  wrap
})

/** How the frame lays out a case. */
export type Layout = "padded" | "centered" | "fullscreen"

export const MetaKey: unique symbol = Symbol.for("thecasebook/Meta") as never

/**
 * Attaches metadata to the record `Case.make` returns and returns the same
 * record, so its cases stay usable in tests.
 */
export const meta = <Cases extends object>(cases: Cases, options: Meta): Cases => {
  Object.defineProperty(cases, MetaKey, { value: options, enumerable: false, configurable: true })
  return cases
}

/** The metadata attached to a record with `meta`, if any. */
export const metaOf = (cases: unknown): Meta | undefined =>
  typeof cases === "object" && cases !== null ? (cases as { [MetaKey]?: Meta })[MetaKey] : undefined

export const Thecasebook = { meta, metaOf, wrapper }
