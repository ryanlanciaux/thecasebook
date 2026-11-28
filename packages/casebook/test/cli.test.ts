import { PNG } from "pngjs"
import { describe, expect, it } from "vitest"
import { globMatch, shotName } from "../src/cli/runtime.ts"
import { comparePng } from "../src/cli/shoot.ts"

const png = (width: number, height: number, paint: (x: number, y: number) => number) => {
  const image = new PNG({ width, height })
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const v = paint(x, y)
      image.data[i] = v
      image.data[i + 1] = v
      image.data[i + 2] = v
      image.data[i + 3] = 255
    }
  }
  return PNG.sync.write(image)
}

describe("cli helpers", () => {
  it("matches case ids with a simple glob", () => {
    expect(globMatch("Button/*", "Button/primary")).toBe(true)
    expect(globMatch("Button/*", "ButtonGroup/primary")).toBe(false)
    expect(globMatch("*/disabled", "ThemeSelect/disabled")).toBe(true)
    expect(globMatch("Search.Panel/*", "SearchXPanel/idle")).toBe(false)
  })

  it("names shots by case, theme and device", () => {
    expect(shotName("Button/primary", "dark", "iphone-se")).toBe("Button--primary--dark--iphone-se.png")
    expect(shotName("A b/c?d", "light", "390x844")).toBe("A_b--c_d--light--390x844.png")
  })

  it("counts different pixels", () => {
    const white = png(10, 10, () => 255)
    const dot = png(10, 10, (x, y) => (x === 3 && y === 4 ? 0 : 255))
    expect(comparePng(white, white).pixels).toBe(0)
    const compared = comparePng(dot, white)
    expect(compared.pixels).toBe(1)
    expect(compared.ratio).toBeCloseTo(0.01)
    expect(comparePng(png(5, 5, () => 0), white).sameSize).toBe(false)
  })
})
