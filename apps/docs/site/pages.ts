export interface Page {
  /** The URL segment: the page lives at `/<slug>/`. The home page uses an empty slug. */
  readonly slug: string
  readonly title: string
  /** The text shown in the picture box on the profile. */
  readonly glyph: string
  /** One sentence for the search results and the page's meta description. */
  readonly summary: string
  /** The page's HTML, a series of `box(...)` sections. */
  readonly body: string
  /** Anchors for the "On this page" list. */
  readonly sections: ReadonlyArray<readonly [id: string, label: string]>
}

export const pageUrl = (page: Pick<Page, "slug">): string => (page.slug === "" ? "/" : `/${page.slug}/`)
