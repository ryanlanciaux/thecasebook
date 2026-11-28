/**
 * Serves and builds the docs pages. In dev it renders a page per request. In a
 * build it emits `<slug>/index.html` for each page and `search-index.json`.
 * The playground shell (`/playground/`) and the frame page are real HTML files
 * that Vite builds as inputs. A static host such as GitHub Pages has no
 * rewrites, so the build also copies the frame page to
 * `/playground/frame/<Component>/<key>/index.html` for every case.
 */

/** The `<Component>/<key>` names of the cases the playground's case modules export. */
const caseIds = async (root: string): Promise<ReadonlyArray<string>> => {
  const { readdirSync } = await import("node:fs")
  const dir = resolve(root, "playground/cases")
  const ids = new Set<string>()
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".cases.ts"))) {
    const exports: Record<string, unknown> = await import(pathToFileURL(resolve(dir, file)).href)
    for (const value of Object.values(exports)) {
      if (Case.isCase(value)) ids.add(value.name)
      else if (typeof value === "object" && value !== null) {
        for (const inner of Object.values(value)) if (Case.isCase(inner)) ids.add(inner.name)
      }
    }
  }
  return [...ids]
}

import { pathToFileURL } from "node:url"
import { resolve } from "node:path"
import { Case } from "@effect/ui/testing"
import type { Plugin } from "vite"
import { pages } from "../site/index.ts"
import { renderPage, searchIndex } from "../site/layout.ts"
import { pageUrl } from "../site/pages.ts"

export const docsPages = (): Plugin => {
  let root = process.cwd()
  return {
  name: "docs-pages",
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next()
      const path = (req.url ?? "/").split("?")[0]!
      if (path === "/search-index.json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8")
        res.end(JSON.stringify(searchIndex(pages)))
        return
      }
      const normalized = path.endsWith("/") ? path : path + "/"
      const page = pages.find((p) => pageUrl(p) === normalized)
      if (page === undefined || normalized.startsWith("/playground/")) return next()
      if (!path.endsWith("/")) {
        res.statusCode = 302
        res.setHeader("Location", normalized)
        res.end()
        return
      }
      res.statusCode = 200
      res.setHeader("Content-Type", "text/html; charset=utf-8")
      res.setHeader("Cache-Control", "no-store")
      res.end(renderPage(page, pages))
    })
    // The frame page is one HTML file served for every case path.
    server.middlewares.use((req, _res, next) => {
      const url = req.url ?? ""
      if ((req.method === "GET" || req.method === "HEAD") && /^\/playground\/frame\/[^?]+/.test(url) && !/\.\w+(\?|$)/.test(url)) {
        req.url = "/playground/frame/index.html" + (url.includes("?") ? url.slice(url.indexOf("?")) : "")
      }
      next()
    })
  },
  configResolved(config) {
    root = config.root
  },
  generateBundle: {
    order: "post",
    async handler(_options, bundle) {
    for (const page of pages) {
      this.emitFile({ type: "asset", fileName: `${page.slug === "" ? "" : page.slug + "/"}index.html`, source: renderPage(page, pages) })
    }
    this.emitFile({ type: "asset", fileName: "search-index.json", source: JSON.stringify(searchIndex(pages)) })
    const frame = bundle["playground/frame/index.html"]
    if (frame === undefined || frame.type !== "asset") throw new Error("docs-pages: the built frame page is missing")
    const ids = await caseIds(root)
    if (ids.length === 0) throw new Error("docs-pages: no cases found")
    for (const id of ids) {
      this.emitFile({ type: "asset", fileName: `playground/frame/${id}/index.html`, source: frame.source })
    }
    }
  }
}
}
