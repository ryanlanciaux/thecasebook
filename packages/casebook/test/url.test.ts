import { describe, expect, it } from "vitest"
import { resolveDevice } from "../src/devices.ts"
import { defaultView, frameUrl, parseFrameUrl, parseHash, printHash } from "../src/url.ts"

describe("shell hash", () => {
  it("reads a full view", () => {
    expect(parseHash("#/SearchPanel/loading?theme=dark&device=iphone-16-pro&tab=model&at=12")).toEqual({
      id: "SearchPanel/loading",
      theme: "dark",
      device: "iphone-16-pro",
      tab: "model",
      at: 12
    })
  })

  it("falls back to defaults for missing or bad values", () => {
    expect(parseHash("")).toEqual(defaultView)
    expect(parseHash("#/Button")).toEqual(defaultView)
    expect(parseHash("#/Button/primary?theme=blue&device=fridge&tab=nope&at=x")).toEqual({ ...defaultView, id: "Button/primary" })
  })

  it("accepts custom sizes", () => {
    expect(parseHash("#/A/b?device=390x844").device).toBe("390x844")
    expect(resolveDevice("390x844")).toMatchObject({ width: 390, height: 844, kind: "phone" })
    expect(resolveDevice("10x10")).toBe(undefined)
  })

  it("round trips, leaving defaults out", () => {
    const view = { id: "Theme select/open key", theme: "dark", device: "pixel-8", tab: "log", at: 3 } as const
    expect(parseHash(printHash(view))).toEqual(view)
    expect(printHash({ ...defaultView, id: "Button/primary" })).toBe("#/Button/primary")
    expect(parseHash("#/Button/primary?device=desktop").device).toBe("desktop")
    expect(parseHash("#/Button/primary?device=responsive").device).toBe("responsive")
  })
})

describe("frame url", () => {
  it("round trips", () => {
    const url = frameUrl("/__thecasebook/", "Button/disabled", { theme: "dark", snapshot: true })
    expect(url).toBe("/__thecasebook/frame/Button/disabled?theme=dark&snapshot=1")
    const parsed = new URL(url, "http://x")
    expect(parseFrameUrl("/__thecasebook/", parsed.pathname, parsed.search)).toEqual({ id: "Button/disabled", theme: "dark", snapshot: true, at: undefined })
    const paused = new URL(frameUrl("/__thecasebook/", "SearchPanel/results", { at: 4 }), "http://x")
    expect(paused.search).toBe("?at=4")
    expect(parseFrameUrl("/__thecasebook/", paused.pathname, paused.search).at).toBe(4)
  })

  it("has no case on the bare frame page", () => {
    expect(parseFrameUrl("/__thecasebook/", "/__thecasebook/frame/", "").id).toBe(undefined)
  })
})
