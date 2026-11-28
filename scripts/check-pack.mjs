// Checks the package as it would ship: builds `thecasebook`, packs it with
// `pnpm pack`, and installs the tarball into a temporary copy of the example
// app. The copy's other dependencies are links to the example app's, so no
// network is needed. Then it runs the gallery, `thecasebook list` and
// `thecasebook render` from the packed build and checks that nothing is loaded
// from the workspace's TypeScript source.
//
// Run: pnpm check:pack
import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PNG } from "pngjs"
import { hostApp, launch, repo } from "./lib.mjs"
import { spawn } from "node:child_process"
import { setTimeout as sleep } from "node:timers/promises"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const pkgDir = join(repo, "packages/casebook")
const dir = mkdtempSync(join(tmpdir(), "thecasebook-pack-"))
let vite
const browser = await launch()
try {
  // 1. Build and pack.
  execFileSync("pnpm", ["build"], { cwd: pkgDir, stdio: "ignore" })
  execFileSync("pnpm", ["pack", "--pack-destination", dir], { cwd: pkgDir, stdio: "ignore" })
  const tarball = readdirSync(dir).find((f) => f.endsWith(".tgz"))
  execFileSync("tar", ["xzf", tarball], { cwd: dir })
  const pkg = join(dir, "package")
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"))
  const targets = Object.values(manifest.exports).flatMap((e) => (typeof e === "string" ? [e] : Object.values(e)))
  check(targets.every((t) => !t.endsWith(".ts") || t.endsWith(".d.ts")), "packed exports point at compiled files")
  check(targets.every((t) => existsSync(join(pkg, t))), "every packed export exists")
  check(manifest.bin.thecasebook === "./dist/cli/bin.js", "packed bin is dist/cli/bin.js")
  check(readFileSync(join(pkg, manifest.bin.thecasebook), "utf8").startsWith("#!/usr/bin/env node"), "the bin keeps its shebang")
  const compiled = readFileSync(join(pkg, "dist/frame/frame.js"), "utf8")
  check(!/from "\.{1,2}\/[^"]+\.ts"/.test(compiled), "compiled modules import .js, not .ts")

  // 2. A copy of the example app with the tarball installed.
  const app = join(dir, "app")
  mkdirSync(join(app, "node_modules"), { recursive: true })
  for (const entry of ["index.html", "src", "package.json", "vite.config.ts"]) cpSync(join(hostApp, entry), join(app, entry), { recursive: true })
  for (const entry of readdirSync(join(hostApp, "node_modules"))) {
    if (entry === "thecasebook" || entry === ".bin" || entry === ".vite") continue
    symlinkSync(join(hostApp, "node_modules", entry), join(app, "node_modules", entry))
  }
  symlinkSync(pkg, join(app, "node_modules", "thecasebook"))
  // The tarball's own dependencies (playwright, pixelmatch, the MCP SDK) come
  // from the workspace's install of the package.
  symlinkSync(join(pkgDir, "node_modules"), join(pkg, "node_modules"))
  const bin = join(app, "node_modules/thecasebook/dist/cli/bin.js")

  // 3. The CLI from the tarball.
  const list = spawnSync("node", [bin, "list", "--json", "--port", "5317"], { cwd: app, encoding: "utf8" })
  check(list.status === 0 && JSON.parse(list.stdout).length === 22, `thecasebook list from the tarball (exit ${list.status})`)
  const out = join(dir, "render.png")
  const render = spawnSync("node", [bin, "render", "SearchPanel/results", "--device", "iphone-se", "--theme", "dark", "--out", out, "--json", "--port", "5317"], {
    cwd: app,
    encoding: "utf8"
  })
  const report = render.status === 0 ? JSON.parse(render.stdout) : {}
  const png = existsSync(out) ? PNG.sync.read(readFileSync(out)) : { width: 0, height: 0 }
  check(report.status === "ok" && report.model?.state?.path === "Ready", "thecasebook render from the tarball reports the Model")
  check(png.width === 375 && png.height === 667, `thecasebook render from the tarball writes the PNG (${png.width}x${png.height})`)

  // 4. The gallery from the tarball, in the copy's own Vite dev server.
  vite = spawn("node", [join(hostApp, "node_modules/vite/bin/vite.js"), "--port", "5318", "--strictPort", "--host", "127.0.0.1"], {
    cwd: app,
    stdio: ["ignore", "pipe", "pipe"]
  })
  let ready = false
  for (let i = 0; i < 150 && !ready; i++) {
    ready = await fetch("http://127.0.0.1:5318/").then((r) => r.ok, () => false)
    if (!ready) await sleep(100)
  }
  check(ready, "the copy's Vite dev server starts")
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const urls = []
  page.on("request", (r) => urls.push(r.url()))
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  let frameLoads = 0
  page.on("framenavigated", (f) => {
    if (f !== page.mainFrame() && f.url().includes("/__thecasebook/frame/")) frameLoads++
  })
  await page.goto("http://127.0.0.1:5318/__thecasebook/#/AccountPage/confirmSignOut")
  // Wait on the frame document's own ready marker, as check-browser does,
  // not only on the shell's copy of it.
  await page.waitForSelector('iframe.cb-frame[data-ready="true"]', { timeout: 30_000 })
  const frame = page.frameLocator("iframe.cb-frame")
  await frame.locator("html[data-thecasebook-ready]").waitFor({ state: "attached", timeout: 30_000 })
  check((await frame.getByText("Sign out now?").count()) === 1, "the gallery from the tarball mounts a wrapped case from its Model")
  check(frameLoads === 1, `the frame document loads once (${frameLoads})`)
  const thecasebookUrls = urls.filter((u) => u.includes("thecasebook") && !u.includes("/__thecasebook/") && !u.includes("/@thecasebook/"))
  check(thecasebookUrls.some((u) => u.includes("/dist/")), "the shell and frame load the compiled modules")
  check(!urls.some((u) => u.includes("packages/casebook/src")), "nothing loads from the workspace source")
  check(errors.length === 0, `no page errors${errors.length > 0 ? ": " + errors.join("; ") : ""}`)
  await page.close()
} catch (error) {
  failures.push(String(error))
  console.log("FAIL " + String(error))
} finally {
  await browser.close()
  if (vite !== undefined && vite.exitCode === null) {
    vite.kill("SIGTERM")
    for (let i = 0; i < 40 && vite.exitCode === null; i++) await sleep(50)
    if (vite.exitCode === null) vite.kill("SIGKILL")
  }
  rmSync(dir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll pack checks passed.")
