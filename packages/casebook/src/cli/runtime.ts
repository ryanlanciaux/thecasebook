/**
 * What every CLI command needs: the host's Vite dev server (started from the
 * current directory with the plugin, or an existing one given with `--url`),
 * headless Chromium, and a way to load a frame and read what it reports.
 */
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { type Browser, chromium, type Page } from "playwright"
import { type Device, resolveDevice } from "../devices.ts"
import type { FrameState } from "../frame/frame.ts"
import type { CaseInfo } from "../protocol.ts"
import { frameUrl, type Theme } from "../url.ts"

export const defaultBase = "/__thecasebook/"

/** Ports thecasebook's own dev server tries, in order. */
export const defaultPorts = [5316, 5317, 5318, 5319]

export interface Server {
  readonly url: string
  readonly base: string
  readonly close: () => Promise<void>
}

const log = (quiet: boolean, message: string) => {
  if (!quiet) process.stderr.write(message + "\n")
}

/**
 * Starts the host's Vite dev server from `root`, with thecasebook's plugin
 * (added for this run when the host's config doesn't have it), or connects
 * to `url`.
 */
export const startServer = async (options: {
  readonly root: string
  readonly url?: string | undefined
  readonly port?: number | undefined
  readonly quiet?: boolean | undefined
}): Promise<Server> => {
  if (options.url !== undefined) {
    const url = options.url.replace(/\/$/, "")
    const parsed = new URL(url)
    const base = parsed.pathname.includes("/__thecasebook") ? parsed.pathname.replace(/\/?$/, "/") : defaultBase
    return { url: parsed.origin, base, close: async () => {} }
  }
  const require = createRequire(join(options.root, "package.json"))
  let vitePath: string
  try {
    vitePath = require.resolve("vite")
  } catch {
    throw new Error(`No vite found from ${options.root}. Run thecasebook in the app's folder or pass --url.`)
  }
  const vite = (await import(pathToFileURL(vitePath).href)) as typeof import("vite")
  const quiet = options.quiet === true
  const ports = options.port === undefined ? defaultPorts : [options.port]
  const create = async (port: number, extra: ReadonlyArray<import("vite").PluginOption>) =>
    vite.createServer({
      root: options.root,
      logLevel: "error",
      clearScreen: false,
      customLogger: {
        ...vite.createLogger("error"),
        info: () => {},
        warn: (msg) => log(quiet, msg),
        error: (msg) => process.stderr.write(msg + "\n")
      },
      plugins: [...extra],
      server: { port, strictPort: true, host: "127.0.0.1", open: false }
    })
  let lastError: unknown
  for (const port of ports) {
    try {
      let server = await create(port, [])
      if (!server.config.plugins.some((plugin) => plugin.name === "thecasebook")) {
        await server.close()
        const { thecasebook } = await import("../vite.ts")
        log(quiet, "thecasebook: the app's Vite config has no thecasebook plugin, so it is added for this run.")
        server = await create(port, [thecasebook()])
      }
      await server.listen()
      const base = (server.config.base ?? "/").replace(/\/$/, "") + defaultBase
      const url = `http://127.0.0.1:${port}`
      log(quiet, `thecasebook: dev server at ${url}${base}`)
      return { url, base, close: () => server.close() }
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`Could not start Vite on ports ${ports.join(", ")}: ${String(lastError)}`)
}

/** Launches headless Chromium: `$CHROMIUM`, /usr/bin/chromium, or Playwright's own. */
export const launchBrowser = (): Promise<Browser> => {
  const executablePath = process.env.CHROMIUM ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined)
  return chromium.launch({
    headless: true,
    ...(executablePath === undefined ? {} : { executablePath }),
    args: ["--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text"]
  })
}

export const deviceOrThrow = (id: string): Device => {
  const device = resolveDevice(id)
  if (device === undefined) throw new Error(`Unknown device "${id}". Use a device id or WxH, such as 390x844.`)
  return device
}

/** A page set up for stable screenshots: dpr 1, reduced motion. */
export const newPage = async (browser: Browser, device: Device, theme: Theme): Promise<Page> => {
  const page = await browser.newPage({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    colorScheme: theme
  })
  return page
}

export interface Loaded {
  readonly state: FrameState
  readonly timedOut: boolean
}

/** Loads a frame page and waits for its ready marker. */
export const loadFrame = async (
  page: Page,
  server: Server,
  id: string | undefined,
  options: {
    readonly theme: Theme
    readonly snapshot: boolean
    readonly at?: number | undefined
    readonly timeout?: number | undefined
  }
): Promise<Loaded> => {
  const url = server.url + (id === undefined ? server.base + "frame/" : frameUrl(server.base, id, options))
  await page.goto(url)
  let timedOut = false
  try {
    await page.waitForSelector("html[data-thecasebook-ready]", { state: "attached", timeout: options.timeout ?? 20_000 })
  } catch {
    timedOut = true
  }
  const state = (await page.evaluate(() => window.__thecasebook)) as FrameState | undefined
  return {
    timedOut,
    state: state ?? { ready: false, id, theme: options.theme, model: undefined, props: undefined, problems: [], log: [], catalog: [] }
  }
}

/** The cases the app defines, read from a bare frame page. */
export const readCatalog = async (browser: Browser, server: Server): Promise<ReadonlyArray<CaseInfo>> => {
  const page = await browser.newPage()
  try {
    const { state, timedOut } = await loadFrame(page, server, undefined, { theme: "light", snapshot: false })
    if (timedOut && state.catalog.length === 0) throw new Error("The frame page did not report its cases in time.")
    return state.catalog
  } finally {
    await page.close()
  }
}

/** Matches a case id against a simple glob: `*` is any text. */
export const globMatch = (pattern: string, id: string): boolean => {
  const escaped = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")
  return new RegExp("^" + escaped + "$").test(id)
}

export interface RenderReport {
  readonly id: string
  readonly theme: Theme
  readonly device: string
  readonly width: number
  readonly height: number
  readonly status: "ok" | "problems" | "timeout" | "notFound" | "rejected"
  /** The entry the page is paused at, for `--at`. */
  readonly at: number | undefined
  /** How many messages were sent after the mount, and why they were refused. */
  readonly sent: { readonly count: number; readonly error: string | undefined } | undefined
  readonly model: unknown
  readonly props: unknown
  readonly problems: FrameState["problems"]
  readonly log: ReadonlyArray<{ readonly seq: number; readonly tag: string; readonly path: string; readonly summary: string }>
}

/** Renders one case and returns the PNG and a report. */
export const renderCase = async (
  browser: Browser,
  server: Server,
  id: string,
  theme: Theme,
  device: Device,
  options?: {
    readonly logTail?: number | undefined
    readonly page?: Page | undefined
    /** Show the case paused at this log entry. */
    readonly at?: number | undefined
    /** Messages (as JSON) to send to the case's component after it mounts. */
    readonly messages?: ReadonlyArray<unknown> | undefined
  }
): Promise<{ readonly png: Buffer; readonly report: RenderReport }> => {
  const logTail = options?.logTail ?? 20
  // A page made for this theme and device can be reused across cases.
  const page = options?.page ?? (await newPage(browser, device, theme))
  try {
    const loaded = await loadFrame(page, server, id, { theme, snapshot: true, at: options?.at })
    let state = loaded.state
    let sent: RenderReport["sent"]
    if (options?.messages !== undefined && options.messages.length > 0 && !loaded.timedOut) {
      const result = await page.evaluate(
        (messages) => window.__thecasebookControl?.send(messages) ?? { sent: 0, error: "The frame has no control API." },
        options.messages as Array<unknown>
      )
      sent = { count: result.sent, error: result.error }
      state = ((await page.evaluate(() => window.__thecasebook)) as FrameState | undefined) ?? state
    }
    const png = await page.screenshot({ animations: "disabled", caret: "hide", scale: "css" })
    const notFound = state.problems.some((p) => p.kind === "notFound")
    const status = notFound
      ? "notFound"
      : loaded.timedOut
      ? "timeout"
      : sent?.error !== undefined
      ? "rejected"
      : state.problems.length > 0
      ? "problems"
      : "ok"
    return {
      png,
      report: {
        id,
        theme,
        device: device.id,
        width: device.width,
        height: device.height,
        status,
        at: options?.at,
        sent,
        model: state.model,
        props: state.props,
        problems: state.problems,
        log: state.log.slice(-logTail).map(({ seq, tag, path, summary }) => ({ seq, tag, path, summary }))
      }
    }
  } finally {
    if (options?.page === undefined) await page.close()
  }
}

/** The file name a shot gets: `<Component>--<key>--<theme>--<device>.png`. */
export const shotName = (id: string, theme: Theme, device: string) =>
  `${id.replace("/", "--").replace(/[^A-Za-z0-9_.-]/g, "_")}--${theme}--${device}.png`
