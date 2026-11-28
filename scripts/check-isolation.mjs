// Checks that thecasebook plugs into the host app without changing it:
//
// 1. With the plugin, the host's pages render exactly as without it (same
//    DOM, same pixels).
// 2. The host's global CSS is not in the shell page (it is in the frame page).
// 3. The shell's CSS is not in the host's pages.
// 4. `vite build` output is byte for byte the same with and without the
//    plugin, and contains no thecasebook code.
//
// Run: pnpm check:isolation
import { execFileSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"
import { hostApp, launch, startVite } from "./lib.mjs"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const hostPages = ["/", "/account"]

// What a page looks like: its DOM after the app settles, a screenshot, and
// where its styles came from.
const capture = async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(url)
  await page.waitForSelector("#app *", { timeout: 20_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  const dom = await page.evaluate(() => document.documentElement.outerHTML)
  const png = await page.screenshot()
  const styles = await stylesOf(page)
  await page.close()
  return { dom, png, styles }
}

const stylesOf = (page) =>
  page.evaluate(() => {
    const sources = [...document.querySelectorAll("style[data-vite-dev-id], link[rel=stylesheet]")].map((el) =>
      el.getAttribute("data-vite-dev-id") ?? el.getAttribute("href") ?? ""
    )
    const text = [...document.styleSheets].map((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText).join("\n")
      } catch {
        return ""
      }
    }).join("\n")
    return { sources, text }
  })

const samePixels = (a, b) => {
  const left = PNG.sync.read(a)
  const right = PNG.sync.read(b)
  if (left.width !== right.width || left.height !== right.height) return -1
  return pixelmatch(left.data, right.data, null, left.width, left.height, { threshold: 0 })
}

// Vite's dev server stamps module URLs with a version (`?v=...`, `?t=...`)
// per run. Strip those before comparing DOMs from two servers.
const normalise = (dom) => dom.replace(/([?&])(v|t)=[0-9a-f]+/g, "$1$2=X")

const browser = await launch()
try {
  const without = await startVite(5314, { THECASEBOOK: "off" })
  const plain = {}
  try {
    for (const path of hostPages) plain[path] = await capture(browser, without.url + path)
    const shellGone = await fetch(without.url + "/__thecasebook/")
    const shellText = await shellGone.text()
    check(!shellText.includes("thecasebook/shell-entry"), "without the plugin there is no gallery")
  } finally {
    await without.stop()
  }

  const withPlugin = await startVite(5315)
  try {
    for (const path of hostPages) {
      const shot = await capture(browser, withPlugin.url + path)
      check(normalise(shot.dom) === normalise(plain[path].dom), `host ${path}: DOM is the same with the plugin`)
      const diff = samePixels(shot.png, plain[path].png)
      check(diff === 0, `host ${path}: screenshot is the same with the plugin (${diff} pixels differ)`)
      const shellCss = shot.styles.sources.filter((s) => s.includes("thecasebook/src") || s.includes("shell.css"))
      check(shellCss.length === 0 && !/\.cb-[a-z]/.test(shot.styles.text), `host ${path}: no shell CSS`)
      const hostCss = shot.styles.sources.filter((s) => s.includes("/src/styles.css"))
      check(hostCss.length === 1, `host ${path}: has its own CSS (sanity)`)
    }

    const page = await browser.newPage()
    await page.goto(withPlugin.url + "/__thecasebook/")
    await page.waitForSelector(".cb-app")
    await page.waitForSelector('iframe.cb-frame[data-ready="true"]', { timeout: 20_000 })
    const shell = await stylesOf(page)
    check(!shell.sources.some((s) => s.includes("/src/styles.css")), "shell page: host CSS module not loaded")
    check(!shell.text.includes("--color-primary") && !shell.text.includes("tailwindcss"), "shell page: no host CSS rules")
    check(shell.sources.some((s) => s.includes("shell.css")), "shell page: has the shell CSS (sanity)")
    const frame = page.frames().find((f) => f.url().includes("/__thecasebook/frame/"))
    const frameStyles = await stylesOf(frame)
    check(frameStyles.sources.some((s) => s.includes("/src/styles.css")), "frame page: has the host CSS")
    check(!/\.cb-[a-z]/.test(frameStyles.text), "frame page: no shell CSS")
    await page.close()
  } finally {
    await withPlugin.stop()
  }
} finally {
  await browser.close()
}

// Builds: same bytes with and without the plugin, and no thecasebook code.
// The output goes outside the project, so Tailwind's source scan of the
// second build can't see the first one's files.
const out = mkdtempSync(join(tmpdir(), "thecasebook-isolation-"))
const build = (env, outDir) => {
  execFileSync("node_modules/.bin/vite", ["build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "warn"], {
    cwd: hostApp,
    env: { ...process.env, ...env },
    stdio: "inherit"
  })
  const files = {}
  const root = outDir
  const walkRoot = (dir, prefix = "") => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walkRoot(full, prefix + entry.name + "/")
      else files[prefix + entry.name] = readFileSync(full)
    }
  }
  walkRoot(root)
  return files
}

const withBuild = build({}, join(out, "with"))
const withoutBuild = build({ THECASEBOOK: "off" }, join(out, "without"))
const names = Object.keys(withBuild).sort()
check(JSON.stringify(names) === JSON.stringify(Object.keys(withoutBuild).sort()), `build: same files (${names.join(", ")})`)
check(names.every((name) => withoutBuild[name]?.equals(withBuild[name])), "build: same bytes with and without the plugin")
const markers = ["__thecasebook", "thecasebook", "runFrame", "runShell", "cb-app", "data-thecasebook-ready"]
const leaked = names.flatMap((name) => markers.filter((m) => withBuild[name].toString("utf8").includes(m)).map((m) => `${name}: ${m}`))
check(leaked.length === 0, `build: no thecasebook code in dist${leaked.length > 0 ? " (" + leaked.join(", ") + ")" : ""}`)
rmSync(out, { recursive: true, force: true })

if (failures.length > 0) {
  console.log(`\n${failures.length} isolation check(s) failed.`)
  process.exit(1)
}
console.log("\nAll isolation checks passed.")
