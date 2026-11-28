/**
 * The Vite plugin. Add it to the host app's Vite config. It applies to
 * `vite dev` only: it serves the gallery shell at `/__thecasebook/` and a frame
 * page per case at `/__thecasebook/frame/<Component>/<key>`, and adds nothing
 * to `vite build`. It never touches the host's index.html, root, router or
 * global styles: the host's `setup` modules (its CSS) are imported only by
 * the frame page.
 */
import type { Plugin, ViteDevServer } from "vite"
import type { ThemeAdapter } from "./frame/frame.ts"

export interface ThecasebookOptions {
  /** Glob, or globs, for case modules. Default `/src/**\/*.cases.ts`. */
  readonly cases?: string | ReadonlyArray<string> | undefined
  /** Modules the frame page imports before the cases, such as the app's CSS. */
  readonly setup?: string | ReadonlyArray<string> | undefined
  /** How the frame shows dark mode. Default: the `dark` class on `<html>`. */
  readonly theme?: ThemeAdapter | undefined
  /** Where the gallery is served. Default `/__thecasebook/`. */
  readonly path?: string | undefined
  /**
   * Whether frames feed Effect UI DevTools. By default they do when the
   * app's Vite config has `DevToolsVite.plugin`.
   */
  readonly devtools?: boolean | undefined
}

export const defaultCases = "/src/**/*.cases.ts"

const shellId = "/@thecasebook/shell-entry"
const frameId = "/@thecasebook/frame-entry"
const resolvedShell = "\0thecasebook-shell-entry"
const resolvedFrame = "\0thecasebook-frame-entry"

const list = (value: string | ReadonlyArray<string> | undefined): ReadonlyArray<string> =>
  value === undefined ? [] : typeof value === "string" ? [value] : value

const page = (title: string, body: string, script: string) =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    "</head>",
    `<body>${body}<script type="module" src="${script}"></script></body>`,
    "</html>",
    ""
  ].join("\n")

/** thecasebook's Vite plugin. See `ThecasebookOptions`. */
export const thecasebook = (options?: ThecasebookOptions): Plugin => {
  const segment = options?.path ?? "/__thecasebook/"
  const cases = list(options?.cases ?? defaultCases)
  const setup = list(options?.setup)
  let base = "/"
  let mount = segment
  let devtools = options?.devtools ?? false
  return {
    name: "thecasebook",
    apply: (_, env) => env.command === "serve" && env.isPreview !== true && !("VITEST" in process.env),
    config: () => ({
      optimizeDeps: {
        include: ["@effect/ui", "@effect/ui/html", "@effect/ui/testing", "@effect/ui/html/testing", "effect"]
      }
    }),
    configResolved: (config) => {
      base = config.base ?? "/"
      mount = base.replace(/\/$/, "") + segment
      devtools = options?.devtools ?? config.plugins.some((plugin) => plugin.name === "effect-ui-devtools")
    },
    resolveId: (id) => (id === shellId ? resolvedShell : id === frameId ? resolvedFrame : undefined),
    load: (id) => {
      if (id === resolvedShell) {
        return [
          'import "thecasebook/shell.css";',
          'import { runShell } from "thecasebook/shell";',
          `runShell(${JSON.stringify({ base: mount })});`,
          ""
        ].join("\n")
      }
      if (id === resolvedFrame) {
        return [
          ...setup.map((module) => `import ${JSON.stringify(module)};`),
          'import { runFrame } from "thecasebook/frame";',
          ...(devtools ? ['import { DevTools } from "@effect/ui-devtools";'] : []),
          `runFrame(import.meta.glob(${JSON.stringify(cases)}), { ...${JSON.stringify({ base: mount, theme: options?.theme ?? {} })}${
            devtools ? ", devtools: () => DevTools.layer()" : ""
          } });`,
          ""
        ].join("\n")
      }
      return undefined
    },
    configureServer: (server: ViteDevServer) => {
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next()
        const url = req.url ?? "/"
        const path = url.split("?")[0]!
        const isShell = path === mount || path === mount.replace(/\/$/, "")
        const isFrame = path.startsWith(mount + "frame/") || path === mount + "frame"
        if (!isShell && !isFrame) return next()
        if (isShell && !path.endsWith("/")) {
          res.statusCode = 302
          res.setHeader("Location", mount + url.slice(path.length))
          res.end()
          return
        }
        const html = isShell
          ? page("thecasebook", '<div id="thecasebook"></div>', base.replace(/\/$/, "") + shellId)
          : page("thecasebook frame", '<div id="thecasebook-root"></div>', base.replace(/\/$/, "") + frameId)
        server.transformIndexHtml(url, html).then((out) => {
          res.statusCode = 200
          res.setHeader("Content-Type", "text/html; charset=utf-8")
          res.setHeader("Cache-Control", "no-store")
          res.end(out)
        }, next)
      })
      server.httpServer?.once("listening", () => {
        const address = server.httpServer?.address()
        const port = typeof address === "object" && address !== null ? address.port : undefined
        if (port !== undefined) server.config.logger.info(`  thecasebook: http://localhost:${port}${mount}`)
      })
    }
  }
}

export default thecasebook
