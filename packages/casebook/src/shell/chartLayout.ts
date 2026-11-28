/**
 * Lays out a machine chart for the Machine tab, with no dependencies: the
 * root's child states in layers from left to right by their distance from
 * the initial state, edges between neighbouring layers as curves with their
 * own port on each box side, and edges that skip a layer or stay in one
 * routed around the outside in lanes, above or below.
 */
import type { MachineChart } from "../protocol.ts"

export interface Box {
  readonly path: string
  readonly key: string
  readonly initial: boolean
  readonly layer: number
  readonly x: number
  readonly y: number
}

export interface Edge {
  readonly source: string
  readonly target: string
  readonly events: ReadonlyArray<string>
  /** SVG path data. */
  readonly d: string
  readonly label: { readonly x: number; readonly y: number }
}

export interface Layout {
  readonly width: number
  readonly height: number
  readonly boxW: number
  readonly boxH: number
  readonly boxes: ReadonlyArray<Box>
  readonly edges: ReadonlyArray<Edge>
}

const boxW = 88
const boxH = 30
const gapX = 56
const rowGap = 22
const margin = 14
const laneGap = 13
const portGap = 7
const radius = 6

const r1 = (n: number) => Math.round(n * 10) / 10

export const layoutChart = (chart: MachineChart): Layout => {
  const root = chart.nodes.find((n) => n.parent === undefined)
  const leaves = root === undefined ? [] : chart.nodes.filter((n) => n.parent === root.path)
  const known = new Set(leaves.map((n) => n.path))

  // One edge per source and target, with every event that takes it.
  const pairs = new Map<string, { source: string; target: string; events: Array<string> }>()
  for (const t of chart.transitions) {
    for (const target of t.targets) {
      if (!known.has(t.source) || !known.has(target) || t.source === target) continue
      const key = t.source + "->" + target
      const pair = pairs.get(key) ?? { source: t.source, target, events: [] }
      if (!pair.events.includes(t.event)) pair.events.push(t.event)
      pairs.set(key, pair)
    }
  }

  // Layers: breadth first from the initial state. States it never reaches go after.
  const layer = new Map<string, number>()
  const start = root?.initial !== undefined && known.has(root.initial) ? root.initial : leaves[0]?.path
  if (start !== undefined) {
    layer.set(start, 0)
    const queue = [start]
    while (queue.length > 0) {
      const at = queue.shift()!
      for (const pair of pairs.values()) {
        if (pair.source === at && !layer.has(pair.target)) {
          layer.set(pair.target, layer.get(at)! + 1)
          queue.push(pair.target)
        }
      }
    }
  }
  let extra = Math.max(-1, ...layer.values()) + 1
  for (const leaf of leaves) if (!layer.has(leaf.path)) layer.set(leaf.path, extra++)
  const layers: Array<Array<string>> = []
  for (const leaf of leaves) (layers[layer.get(leaf.path)!] ??= []).push(leaf.path)

  const index = (path: string) => layers[layer.get(path)!]!.indexOf(path)
  const columnHeight = (n: number) => n * boxH + (n - 1) * rowGap
  const tallest = Math.max(0, ...layers.map((l) => columnHeight(l.length)))

  // Which edges go around, and on which side. A state in the top half of
  // its layer sends around the top, the rest around the bottom.
  type Route = { readonly pair: { source: string; target: string; events: Array<string> }; readonly kind: "next" | "back" | "around"; side: "top" | "bottom"; lane: number }
  const routes: Array<Route> = [...pairs.values()].map((pair) => {
    const span = layer.get(pair.target)! - layer.get(pair.source)!
    const kind = span === 1 ? "next" : span === -1 ? "back" : "around"
    const n = layers[layer.get(pair.source)!]!.length
    const side = index(pair.source) <= (n - 1) / 2 ? "top" : "bottom"
    return { pair, kind, side, lane: 0 }
  })
  const lanes = { top: 0, bottom: 0 }
  for (const route of routes) if (route.kind === "around") route.lane = lanes[route.side]++

  const top = margin + lanes.top * laneGap
  const positions = new Map<string, { x: number; y: number }>()
  layers.forEach((column, l) => {
    const offset = (tallest - columnHeight(column.length)) / 2
    column.forEach((path, i) => positions.set(path, { x: margin + l * (boxW + gapX), y: top + offset + i * (boxH + rowGap) }))
  })
  const width = margin * 2 + layers.length * boxW + Math.max(0, layers.length - 1) * gapX
  const height = top + tallest + margin + lanes.bottom * laneGap
  const center = (path: string) => {
    const p = positions.get(path)!
    return { x: p.x + boxW / 2, y: p.y + boxH / 2 }
  }

  // Ports: every edge end on a box side gets its own point, ordered by
  // where the other end is, so edges leave and arrive side by side.
  type End = { readonly route: Route; readonly end: "source" | "target"; readonly other: number; readonly order: number }
  const sides = new Map<string, Array<End>>()
  const add = (path: string, side: string, end: End) => {
    const key = path + "|" + side
    sides.set(key, [...(sides.get(key) ?? []), end])
  }
  for (const route of routes) {
    const { source, target } = route.pair
    if (route.kind === "around") {
      add(source, route.side, { route, end: "source", other: center(target).x, order: route.lane })
      add(target, route.side, { route, end: "target", other: center(source).x, order: route.lane })
    } else {
      const forward = route.kind === "next"
      // Forward edges sit above the edge coming back between the same two states.
      add(source, forward ? "right" : "left", { route, end: "source", other: center(target).y, order: forward ? 0 : 1 })
      add(target, forward ? "left" : "right", { route, end: "target", other: center(source).y, order: forward ? 0 : 1 })
    }
  }
  const port = new Map<string, number>()
  for (const [key, ends] of sides) {
    const horizontal = key.endsWith("|top") || key.endsWith("|bottom")
    ends.sort((a, b) => a.other - b.other || (horizontal ? b.order - a.order : a.order - b.order))
    const span = horizontal ? boxW / 2 - 10 : boxH / 2 - 4
    ends.forEach((end, i) => {
      const offset = Math.max(-span, Math.min(span, (i - (ends.length - 1) / 2) * (horizontal ? portGap * 1.6 : portGap)))
      port.set(end.route.pair.source + "->" + end.route.pair.target + "|" + end.end, offset)
    })
  }
  const offsetOf = (route: Route, end: "source" | "target") => port.get(route.pair.source + "->" + route.pair.target + "|" + end) ?? 0

  const edges: Array<Edge> = routes.map((route) => {
    const { source, target, events } = route.pair
    const a = positions.get(source)!
    const b = positions.get(target)!
    const so = offsetOf(route, "source")
    const to = offsetOf(route, "target")
    if (route.kind !== "around") {
      const forward = route.kind === "next"
      const sx = forward ? a.x + boxW : a.x
      const tx = forward ? b.x : b.x + boxW
      const sy = a.y + boxH / 2 + so
      const ty = b.y + boxH / 2 + to
      const d = Math.abs(tx - sx) / 2
      const dir = forward ? 1 : -1
      return {
        source,
        target,
        events,
        d: `M ${r1(sx)} ${r1(sy)} C ${r1(sx + dir * d)} ${r1(sy)} ${r1(tx - dir * d)} ${r1(ty)} ${r1(tx)} ${r1(ty)}`,
        label: { x: r1((sx + tx) / 2), y: r1((sy + ty) / 2 - 5) }
      }
    }
    const up = route.side === "top"
    const sx = a.x + boxW / 2 + so
    const tx = b.x + boxW / 2 + to
    const sy = up ? a.y : a.y + boxH
    const ty = up ? b.y : b.y + boxH
    const laneY = up ? top - (route.lane + 1) * laneGap + 4 : top + tallest + (route.lane + 1) * laneGap - 4
    const v = up ? 1 : -1
    const h = tx > sx ? 1 : -1
    const d = [
      `M ${r1(sx)} ${r1(sy)}`,
      `V ${r1(laneY + v * radius)}`,
      `Q ${r1(sx)} ${r1(laneY)} ${r1(sx + h * radius)} ${r1(laneY)}`,
      `H ${r1(tx - h * radius)}`,
      `Q ${r1(tx)} ${r1(laneY)} ${r1(tx)} ${r1(laneY + v * radius)}`,
      `V ${r1(ty)}`
    ].join(" ")
    return { source, target, events, d, label: { x: r1((sx + tx) / 2), y: r1(up ? laneY - 3 : laneY + 10) } }
  })

  const boxes: Array<Box> = leaves.map((leaf) => ({
    path: leaf.path,
    key: leaf.key,
    initial: root?.initial === leaf.path,
    layer: layer.get(leaf.path)!,
    ...positions.get(leaf.path)!
  }))
  return { width, height, boxW, boxH, boxes, edges }
}
