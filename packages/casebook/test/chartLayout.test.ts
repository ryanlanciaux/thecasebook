import { describe, expect, it } from "vitest"
import type { MachineChart } from "../src/protocol.ts"
import { layoutChart } from "../src/shell/chartLayout.ts"

const node = (path: string, parent?: string, extra: Partial<MachineChart["nodes"][number]> = {}) => ({
  path,
  key: path,
  type: parent === undefined ? "compound" : "atomic",
  parent,
  initial: undefined,
  children: [],
  ...extra
})
const t = (source: string, event: string, target: string) => ({ source, event, trigger: "event", targets: [target] })

// The example app's search machine.
const search: MachineChart = {
  initial: "",
  nodes: [
    node("", undefined, { initial: "Idle", children: ["Idle", "Loading", "Ready", "Failed"] }),
    node("Idle", ""),
    node("Loading", ""),
    node("Ready", ""),
    node("Failed", "")
  ],
  transitions: [
    { source: "", event: "UpdatedQuery", trigger: "event", targets: [] },
    t("Idle", "SubmittedSearch", "Loading"),
    t("Loading", "ClickedReset", "Idle"),
    t("Loading", "SucceededRunSearch", "Ready"),
    t("Loading", "FailedRunSearch", "Failed"),
    t("Ready", "ClickedReset", "Idle"),
    t("Ready", "SubmittedSearch", "Loading"),
    t("Failed", "ClickedReset", "Idle"),
    t("Failed", "SubmittedSearch", "Loading")
  ]
}

// Samples an SVG path made of M, C, Q, H and V into points.
const sample = (d: string): Array<[number, number]> => {
  const tokens = d.match(/[MCQHV]|-?[\d.]+/g)!
  const points: Array<[number, number]> = []
  let x = 0
  let y = 0
  let i = 0
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const command = tokens[i++]
    if (command === "M") {
      x = num()
      y = num()
      points.push([x, y])
    } else if (command === "H" || command === "V") {
      const to = num()
      const [tx, ty] = command === "H" ? [to, y] : [x, to]
      for (let s = 1; s <= 8; s++) points.push([x + ((tx - x) * s) / 8, y + ((ty - y) * s) / 8])
      x = tx
      y = ty
    } else if (command === "C" || command === "Q") {
      const p = command === "C" ? [num(), num(), num(), num(), num(), num()] : [num(), num(), num(), num()]
      const [ex, ey] = [p.at(-2)!, p.at(-1)!]
      for (let s = 1; s <= 24; s++) {
        const u = s / 24
        const v = 1 - u
        points.push(
          command === "C"
            ? [v ** 3 * x + 3 * v * v * u * p[0]! + 3 * v * u * u * p[2]! + u ** 3 * ex, v ** 3 * y + 3 * v * v * u * p[1]! + 3 * v * u * u * p[3]! + u ** 3 * ey]
            : [v * v * x + 2 * v * u * p[0]! + u * u * ex, v * v * y + 2 * v * u * p[1]! + u * u * ey]
        )
      }
      x = ex
      y = ey
    }
  }
  return points
}

// Whether two polylines cross or touch.
const crosses = (a: Array<[number, number]>, b: Array<[number, number]>) => {
  const cross = (o: [number, number], p: [number, number], q: [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const within = (p: [number, number], q: [number, number], r: [number, number]) =>
    Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1])
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      const [p1, p2, q1, q2] = [a[i - 1]!, a[i]!, b[j - 1]!, b[j]!]
      const d1 = cross(q1, q2, p1)
      const d2 = cross(q1, q2, p2)
      const d3 = cross(p1, p2, q1)
      const d4 = cross(p1, p2, q2)
      if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
      if (d1 === 0 && within(q1, q2, p1)) return true
      if (d2 === 0 && within(q1, q2, p2)) return true
      if (d3 === 0 && within(p1, p2, q1)) return true
      if (d4 === 0 && within(p1, p2, q2)) return true
    }
  }
  return false
}

describe("the crossing check", () => {
  it("finds a crossing and passes parallel lines", () => {
    expect(crosses(sample("M 0 0 H 10"), sample("M 5 -5 V 5"))).toBe(true)
    expect(crosses(sample("M 0 0 H 10"), sample("M 0 3 H 10"))).toBe(false)
  })
})

describe("layoutChart", () => {
  const layout = layoutChart(search)

  it("puts the initial state on the left and states in layers by distance", () => {
    const layerOf = Object.fromEntries(layout.boxes.map((b) => [b.path, b.layer]))
    expect(layerOf).toEqual({ Idle: 0, Loading: 1, Ready: 2, Failed: 2 })
    const box = (path: string) => layout.boxes.find((b) => b.path === path)!
    expect(box("Idle").x).toBeLessThan(box("Loading").x)
    expect(box("Ready").y).toBeLessThan(box("Failed").y)
    expect(box("Idle").initial).toBe(true)
  })

  it("draws one edge per state pair, and no two edges cross", () => {
    expect(layout.edges.map((e) => `${e.source}->${e.target}`).sort()).toEqual([
      "Failed->Idle",
      "Failed->Loading",
      "Idle->Loading",
      "Loading->Failed",
      "Loading->Idle",
      "Loading->Ready",
      "Ready->Idle",
      "Ready->Loading"
    ])
    const sampled = layout.edges.map((e) => ({ id: `${e.source}->${e.target}`, points: sample(e.d) }))
    const crossing: Array<string> = []
    for (let i = 0; i < sampled.length; i++) {
      for (let j = i + 1; j < sampled.length; j++) {
        if (crosses(sampled[i]!.points, sampled[j]!.points)) crossing.push(`${sampled[i]!.id} x ${sampled[j]!.id}`)
      }
    }
    expect(crossing).toEqual([])
  })

  it("gives every edge end its own point", () => {
    const ends = layout.edges.flatMap((e) => {
      const points = sample(e.d)
      return [points[0]!, points.at(-1)!].map(([x, y]) => `${x},${y}`)
    })
    expect(new Set(ends).size).toBe(ends.length)
  })

  it("keeps every edge inside the drawing", () => {
    for (const e of layout.edges) {
      for (const [x, y] of sample(e.d)) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(layout.width)
        expect(y).toBeLessThanOrEqual(layout.height)
      }
    }
  })
})
