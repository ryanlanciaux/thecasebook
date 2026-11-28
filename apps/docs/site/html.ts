/** Small HTML helpers the content modules use. Everything here returns a string of HTML. */

export const esc = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

/** Inline code. */
export const c = (text: string): string => `<code>${esc(text)}</code>`

/** A code block. The text is escaped, and a leading and trailing newline are trimmed. */
export const code = (source: string, label?: string): string =>
  `<pre${label === undefined ? "" : ` data-label="${esc(label)}"`}>${esc(source.replace(/^\n/, "").replace(/\n$/, ""))}</pre>`

/** A boxed section with a blue title bar, as on a profile page. */
export const box = (title: string, body: string, id?: string): string =>
  `<div class="box${body.includes('class="playground"') ? " wide" : ""}"${id === undefined ? "" : ` id="${esc(id)}"`}><h3>${esc(title)}</h3><div class="box-body">${body}</div></div>`

/** Label and value rows, like the Information box of a profile. */
export const info = (rows: ReadonlyArray<readonly [label: string, value: string]>): string =>
  `<table class="info">${rows.map(([label, value]) => `<tr><th>${esc(label)}:</th><td>${value}</td></tr>`).join("")}</table>`

/** A plain table with a header row. Cells are HTML. */
export const table = (head: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>): string =>
  `<table class="grid"><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("")}</table>`

export const list = (items: ReadonlyArray<string>): string => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`

/**
 * The live playground: the real thecasebook gallery shell in an iframe, opened on a case.
 * `caseId` is `<Component>/<key>`, `query` is the shell's hash query such as `tab=model`.
 */
export const playground = (caseId: string, options?: { readonly height?: number; readonly query?: string; readonly device?: string }): string => {
  // The gallery is narrow inside a docs page, so cases open at a small custom device size.
  const query = [`device=${options?.device ?? "320x240"}`, ...(options?.query === undefined ? [] : [options.query])].join("&")
  const hash = `#/${caseId}?${query}`
  const src = `/playground/${hash}`
  return (
    `<iframe class="playground" title="thecasebook playground, ${esc(caseId)}" src="${esc(src)}" ` +
    `style="height:${options?.height ?? 460}px" loading="lazy"></iframe>` +
    `<p class="caption">This is the real thecasebook gallery running Effect UI components. ` +
    `<a href="${esc(src)}" target="_blank" rel="noopener">Open it in its own tab</a>.</p>`
  )
}
