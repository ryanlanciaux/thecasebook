/**
 * The shell's URL state, kept in the hash so the host's router never sees
 * it: `#/<Component>/<key>?theme=dark&device=iphone-16-pro`.
 */
import { resolveDevice, responsiveDevice } from "./devices.ts"

export type Theme = "light" | "dark"

export const panelTabs = ["controls", "model", "log", "machine", "problems"] as const
export type PanelTab = (typeof panelTabs)[number]

export interface View {
  /** The case's name, `<Component>/<key>`, or `undefined` when none is chosen. */
  readonly id: string | undefined
  readonly theme: Theme
  /** `"responsive"`, a device id, or a custom `WxH`. */
  readonly device: string
  readonly tab: PanelTab
  /** The log entry the stage is paused at. */
  readonly at: number | undefined
}

export const defaultView: View = { id: undefined, theme: "light", device: responsiveDevice, tab: "controls", at: undefined }

const decodeSegment = (segment: string): string | undefined => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

/** Reads a view from a hash such as `#/Button/primary?theme=dark`. */
export const parseHash = (hash: string): View => {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash
  const q = raw.indexOf("?")
  const path = q < 0 ? raw : raw.slice(0, q)
  const search = new URLSearchParams(q < 0 ? "" : raw.slice(q + 1))
  const segments = path.split("/").filter((s) => s !== "").map(decodeSegment)
  const id = segments.length === 2 && segments.every((s) => s !== undefined && s !== "")
    ? segments.join("/")
    : undefined
  const theme = search.get("theme") === "dark" ? "dark" : "light"
  const deviceParam = search.get("device")
  const device = deviceParam === responsiveDevice || (deviceParam !== null && resolveDevice(deviceParam) !== undefined)
    ? deviceParam
    : responsiveDevice
  const tabParam = search.get("tab")
  const tab = panelTabs.find((t) => t === tabParam) ?? defaultView.tab
  const atParam = search.get("at")
  const at = atParam !== null && /^\d+$/.test(atParam) ? Number(atParam) : undefined
  return { id, theme, device, tab, at }
}

/** Writes a view as a hash. Defaults are left out. */
export const printHash = (view: View): string => {
  const path = view.id === undefined ? "/" : "/" + view.id.split("/").map(encodeURIComponent).join("/")
  const search = new URLSearchParams()
  if (view.theme !== defaultView.theme) search.set("theme", view.theme)
  if (view.device !== defaultView.device) search.set("device", view.device)
  if (view.tab !== defaultView.tab) search.set("tab", view.tab)
  if (view.at !== undefined) search.set("at", String(view.at))
  const query = search.toString()
  return "#" + path + (query === "" ? "" : "?" + query)
}

/** The frame page's URL for a case, under the plugin's base. */
export const frameUrl = (
  base: string,
  id: string,
  options?: {
    readonly theme?: Theme | undefined
    readonly snapshot?: boolean | undefined
    /** A log entry to show the case paused at, as `thecasebook render --at` does. */
    readonly at?: number | undefined
  }
): string => {
  const search = new URLSearchParams()
  if (options?.theme === "dark") search.set("theme", "dark")
  if (options?.snapshot === true) search.set("snapshot", "1")
  if (options?.at !== undefined) search.set("at", String(options.at))
  const query = search.toString()
  return base + "frame/" + id.split("/").map(encodeURIComponent).join("/") + (query === "" ? "" : "?" + query)
}

/** Reads the case id and options from a frame page's path and search. */
export const parseFrameUrl = (
  base: string,
  pathname: string,
  search: string
): {
  readonly id: string | undefined
  readonly theme: Theme
  readonly snapshot: boolean
  readonly at: number | undefined
} => {
  const prefix = base + "frame/"
  const params = new URLSearchParams(search)
  const theme = params.get("theme") === "dark" ? "dark" : "light"
  const snapshot = params.get("snapshot") === "1"
  const atParam = params.get("at")
  const at = atParam !== null && /^\d+$/.test(atParam) ? Number(atParam) : undefined
  if (!pathname.startsWith(prefix)) return { id: undefined, theme, snapshot, at }
  const segments = pathname.slice(prefix.length).split("/").filter((s) => s !== "").map(decodeSegment)
  const id = segments.length === 2 && segments.every((s) => s !== undefined && s !== "") ? segments.join("/") : undefined
  return { id, theme, snapshot, at }
}
