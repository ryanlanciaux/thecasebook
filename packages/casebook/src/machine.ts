/**
 * Describes an effect-machine definition for the Machine tab. Import this
 * module only from case files that use a machine, so apps without
 * `@typeonce/effect-machine` never load it.
 */
import { Machine } from "@typeonce/effect-machine"
import type { MachineChart, MachineDescriptor } from "./index.ts"

export type { MachineChart, MachineDescriptor }

const chartOf = (machine: Machine.Machine.Any): MachineChart => {
  const nodes = (Machine.stateNodes(machine as never) as unknown as ReadonlyArray<Record<string, unknown>>).map((node) => ({
    path: String(node.path),
    key: String(node.key),
    type: String(node.type),
    parent: node.parent === undefined ? undefined : String(node.parent),
    initial: node.initial === undefined ? undefined : String(node.initial),
    children: Array.isArray(node.children) ? node.children.map(String) : []
  }))
  const transitions = Machine.transitionDefinitions(machine as never).map((definition) => {
    const trigger = definition.trigger as { readonly type: string; readonly event?: PropertyKey }
    return {
      source: String(definition.source),
      event: trigger.event === undefined ? trigger.type : String(trigger.event),
      trigger: trigger.type,
      targets: definition.branches.flatMap((branch) => {
        const target = (branch as { readonly target?: unknown }).target
        return target === undefined ? [] : [String(target)]
      })
    }
  })
  const initial = Machine.initialDefinition(machine as never)
  return { nodes, transitions, initial: String(initial.target) }
}

/**
 * Builds the descriptor for `Thecasebook.meta(cases, { machine })`.
 *
 * `snapshot` maps the component's Model to the machine snapshot. By default
 * the Model is the snapshot.
 */
export const describe = (
  machine: Machine.Machine.Any,
  options?: { readonly snapshot?: ((model: unknown) => unknown) | undefined }
): MachineDescriptor => {
  const toSnapshot = options?.snapshot ?? ((model: unknown) => model)
  let chart: MachineChart | undefined
  return {
    chart: () => (chart ??= chartOf(machine)),
    active: (model) => {
      try {
        return Machine.configuration(machine as never, toSnapshot(model) as never).map((node) => String(node.path))
      } catch {
        return []
      }
    },
    enabled: (model) => {
      try {
        return Machine.enabled(machine as never, toSnapshot(model) as never).map(String)
      } catch {
        return []
      }
    }
  }
}

export const ThecasebookMachine = { describe }
