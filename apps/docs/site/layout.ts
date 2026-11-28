import { esc } from "./html.ts"
import { type Page, pageUrl } from "./pages.ts"

export const repoUrl = "https://github.com/ryanlanciaux/thecasebook"

const topLinks: ReadonlyArray<readonly [slug: string, label: string]> = [
  ["", "home"],
  ["getting-started", "getting started"],
  ["gallery", "playground"],
  ["cli", "cli"],
  ["mcp", "mcp"]
]

export const renderPage = (page: Page, pages: ReadonlyArray<Page>): string => {
  const link = (p: Page) =>
    `<li${p.slug === page.slug ? ' class="here"' : ""}><a href="${pageUrl(p)}">${esc(p.title.toLowerCase())}</a></li>`
  const top = topLinks
    .map(([slug, label]) => `<a href="${slug === "" ? "/" : `/${slug}/`}"${slug === page.slug ? ' class="here"' : ""}>${label}</a>`)
    .join("")
  const onThisPage =
    page.sections.length === 0
      ? ""
      : `<ul class="side-links">${page.sections.map(([id, label]) => `<li><a href="#${esc(id)}">${esc(label)}</a></li>`).join("")}</ul>`
  const title = page.slug === "" ? "thecasebook docs" : `${page.title} | thecasebook docs`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(page.summary)}">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/docs.css">
</head>
<body>
<div id="header"><div class="wrap">
<a id="wordmark" href="/">[ thecasebook ]</a>
<div id="topnav">${top}</div>
</div></div>
<div id="page" class="wrap">
<div id="left">
<form id="search" action="/" role="search">
<label for="q">search the docs</label>
<input id="q" type="text" autocomplete="off" placeholder="plugin, render, MCP">
<button type="submit">search</button>
</form>
<div id="results" hidden></div>
<div class="side-box"><h3>quick links</h3>
<ul>${pages.map(link).join("")}</ul>
</div>
<div class="side-box"><h3>elsewhere</h3>
<ul><li><a href="${repoUrl}">source on github</a></li><li><a href="/playground/" target="_blank" rel="noopener">playground, full page</a></li></ul>
</div>
</div>
<div id="main">
<div class="profile">
<div class="picture">
<div class="photo" aria-hidden="true">${esc(page.glyph)}</div>
<ul class="side-links">
<li><a href="${repoUrl}">view source</a></li>
<li><a href="/playground/" target="_blank" rel="noopener">open playground</a></li>
</ul>
${onThisPage === "" ? "" : `<div class="on-page"><h4>on this page</h4>${onThisPage}</div>`}
</div>
<div class="content">
<h1>${esc(page.title)}</h1>
<p class="summary">${esc(page.summary)}</p>
${page.body}
</div>
</div>
</div>
</div>
<div id="footer" class="wrap">
<a href="${repoUrl}">github</a> | <a href="${repoUrl}#readme">readme</a> | <a href="${repoUrl}/blob/main/LICENSE">licence</a>
<p>thecasebook docs. The pages describe thecasebook as the README and the code have it.</p>
</div>
<script src="/docs.js"></script>
</body>
</html>
`
}

export const searchIndex = (pages: ReadonlyArray<Page>) =>
  pages.map((p) => ({
    url: pageUrl(p),
    title: p.title,
    summary: p.summary,
    text: (p.title + " " + p.summary + " " + p.body.replace(/<[^>]+>/g, " ")).replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").toLowerCase()
  }))
