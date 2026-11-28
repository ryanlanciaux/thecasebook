// Serves dist/ the way GitHub Pages does: files as they are, a folder URL gets
// its index.html, a folder URL without the slash redirects to the slash, and
// there are no rewrites. Usage: node scripts/serve.mjs [port] [host]
import { createServer } from "node:http"
import { readFile, stat } from "node:fs/promises"
import { extname, join, normalize, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../dist")
const port = Number(process.argv[2] ?? process.env.PORT ?? 5340)
const host = process.argv[3] ?? process.env.HOST ?? "0.0.0.0"
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".map": "application/json"
}

const exists = async (file) => {
  try {
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

createServer(async (req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0])
  const safe = normalize(path).replace(/^(\.\.[/\\])+/, "")
  let file = join(root, safe)
  if (path.endsWith("/")) file = join(file, "index.html")
  if (!file.startsWith(root) || !(await exists(file))) {
    // A folder URL without the slash redirects to the slash, as most hosts do.
    if (extname(path) === "" && (await exists(join(root, safe, "index.html")))) {
      res.writeHead(302, { Location: path + "/" + (req.url?.includes("?") ? req.url.slice(req.url.indexOf("?")) : "") }).end()
      return
    }
    res.writeHead(404, { "Content-Type": "text/plain" }).end("not found")
    return
  }
  res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" })
  res.end(await readFile(file))
}).listen(port, host, () => console.log(`docs: http://${host}:${port}/`))
