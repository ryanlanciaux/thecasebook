import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Case } from "@effect/ui/testing"
import { describe, expect, it } from "vitest"
import * as cases from "../playground/cases/controls.cases.ts"
import { renderPage, searchIndex } from "../site/layout.ts"
import { pages } from "../site/index.ts"
import { pageUrl } from "../site/pages.ts"

const html = pages.map((page) => ({ page, html: renderPage(page, pages) }))
const caseIds = new Set(
  Object.values(cases).flatMap((record) => Object.values(record).filter(Case.isCase).map((c) => c.name))
)

describe("docs pages", () => {
  it("has a unique url for every page", () => {
    const urls = pages.map(pageUrl)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it("links only to pages, anchors and files that exist", () => {
    const urls = new Set(pages.map(pageUrl))
    const publicFiles = new Set(readdirSync(resolve(import.meta.dirname, "../public")).map((f) => "/" + f))
    for (const { page, html: text } of html) {
      const ids = new Set([...text.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
      for (const [, href] of text.matchAll(/ href="([^"]+)"/g)) {
        if (href!.startsWith("https://") || href!.startsWith("data:") || href!.startsWith("/playground/")) continue
        if (href!.startsWith("#")) expect(ids, `${page.slug}: ${href}`).toContain(href!.slice(1))
        else expect(urls.has(href!) || publicFiles.has(href!), `${page.slug}: ${href}`).toBe(true)
      }
    }
  })

  it("lists every section anchor in the page body", () => {
    for (const { page, html: text } of html) {
      for (const [id] of page.sections) expect(text, `${page.slug}: #${id}`).toContain(` id="${id}"`)
    }
  })

  it("embeds only cases the playground defines", () => {
    let embeds = 0
    for (const { html: text } of html) {
      for (const [, hash] of text.matchAll(/ src="\/playground\/#\/([^"?]+)/g)) {
        embeds++
        expect(caseIds.has(hash!), hash).toBe(true)
      }
    }
    expect(embeds).toBeGreaterThan(3)
  })

  it("embeds a live frame preview and an open-playground button next to each shell", () => {
    let previews = 0
    for (const { page, html: text } of html) {
      const shells = [...text.matchAll(/ src="\/playground\/#\/([^"?]+)/g)].map((m) => m[1]!)
      const frames = [...text.matchAll(/ src="\/playground\/frame\/([^"]+)\//g)].map((m) => m[1]!)
      if (shells.length === 0) {
        expect(frames, page.slug).toEqual([])
        continue
      }
      expect(frames, page.slug).toEqual(shells)
      expect(text, page.slug).toContain("Open the playground")
      expect(text, page.slug).toContain('class="box wide"')
      for (const id of frames) expect(caseIds.has(id), id).toBe(true)
      previews += frames.length
    }
    expect(previews).toBeGreaterThan(3)
  })

  it("keeps the copy plain: no em dashes, no images, no external scripts", () => {
    for (const { page, html: text } of html) {
      expect(text, page.slug).not.toMatch(/[\u2013\u2014]/)
      expect(text, page.slug).not.toMatch(/<img|<script src="https?:/)
    }
  })

  it("builds a search index entry per page", () => {
    expect(searchIndex(pages)).toHaveLength(pages.length)
  })

  it("publishes the custom domain", () => {
    expect(readFileSync(resolve(import.meta.dirname, "../public/CNAME"), "utf8").trim()).toBe("thecasebook.dev")
  })
})
