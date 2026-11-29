/** A viewport the stage and the CLI can show a case at, in CSS pixels. */
export interface Device {
  readonly id: string
  readonly label: string
  readonly width: number
  readonly height: number
  readonly kind: "desktop" | "tablet" | "phone"
}

export const devices: ReadonlyArray<Device> = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900, kind: "desktop" },
  { id: "laptop", label: "Laptop", width: 1280, height: 800, kind: "desktop" },
  { id: "tablet", label: "Tablet", width: 820, height: 1180, kind: "tablet" },
  { id: "iphone-16-pro", label: "iPhone 16 Pro", width: 402, height: 874, kind: "phone" },
  { id: "iphone-se", label: "iPhone SE", width: 375, height: 667, kind: "phone" },
  { id: "pixel-8", label: "Pixel 8", width: 412, height: 915, kind: "phone" }
]

export const defaultDevice = "desktop"

/** Gallery-only viewport mode that fills the stage at 1:1 with no device frame. */
export const responsiveDevice = "responsive"

const custom = /^(\d{2,5})x(\d{2,5})$/

/**
 * Resolves a device id, or a custom size written `WxH` (such as `390x844`).
 * Returns `undefined` for anything else.
 */
export const resolveDevice = (id: string): Device | undefined => {
  const found = devices.find((device) => device.id === id)
  if (found !== undefined) return found
  const match = custom.exec(id)
  if (match === null) return undefined
  const width = Number(match[1])
  const height = Number(match[2])
  if (width < 100 || height < 100 || width > 10000 || height > 10000) return undefined
  return { id, label: `${width}x${height}`, width, height, kind: width < 600 ? "phone" : width < 1024 ? "tablet" : "desktop" }
}
