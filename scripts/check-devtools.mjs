// thecasebook next to Effect UI DevTools in one Vite server
// (examples/host-app/vite.devtools.config.ts, DevTools server on 5319):
//
// 1. The gallery works, and DevTools doesn't inspect or show over the shell.
// 2. A gallery frame feeds DevTools: its session and the case's Model are
//    in the DevTools MCP server, and thecasebook's own Log tab still works.
// 3. Snapshot frames hide the DevTools launcher, so a render with DevTools
//    on has the same pixels as one without.
// 4. The upstream workbench page still works.
//
// Run: pnpm check:devtools
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"
import { launch, startVite } from "./lib.mjs"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const text = (result) => result.content.map((c) => c.text ?? "").join("\n")

const snapshot = async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 1, reducedMotion: "reduce" })
  await page.goto(url + "/__thecasebook/frame/SearchPanel/results?snapshot=1")
  await page.waitForSelector("html[data-thecasebook-ready]", { state: "attached", timeout: 20_000 })
  await page.waitForTimeout(500)
  const launcher = await page.locator("iframe[data-effect-ui-devtools]").count()
  const visible = launcher === 0 ? false : await page.locator("iframe[data-effect-ui-devtools]").isVisible()
  const png = await page.screenshot({ animations: "disabled", caret: "hide" })
  await page.close()
  return { png, launcher, visible }
}

const browser = await launch()
try {
  const plain = await startVite(5314)
  let plainShot
  try {
    plainShot = await snapshot(browser, plain.url)
  } finally {
    await plain.stop()
  }

  const vite = await startVite(5318, {}, ["--config", "vite.devtools.config.ts"])
  const mcp = new Client({ name: "thecasebook-devtools-check", version: "0.0.0" })
  try {
    check(vite.output().includes("Effect UI DevTools: http://127.0.0.1:5319"), "DevTools server started on 5319")
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e)))
    await page.goto(vite.url + "/__thecasebook/#/SearchPanel/results")
    await page.waitForSelector('iframe.cb-frame[data-ready="true"]', { timeout: 20_000 })
    await page.waitForTimeout(1000)
    const shellLauncher = page.locator("body > iframe[data-effect-ui-devtools]")
    check((await shellLauncher.count()) === 0 || !(await shellLauncher.isVisible()), "the DevTools launcher is hidden in the shell")
    const frame = page.frameLocator("iframe.cb-frame")
    check(await frame.locator("iframe[data-effect-ui-devtools]").isVisible(), "the DevTools overlay shows in the frame")

    await mcp.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:5319/mcp")))
    const sessions = text(await mcp.callTool({ name: "list_sessions", arguments: {} }))
    check(sessions.includes("SearchPanel"), "DevTools holds the frame's session")
    check(!sessions.includes("thecasebook"), "DevTools does not hold the shell's session")
    const session = /"?(?:session|id)"?\s*[:=]\s*"([^"]+)"[^\n]*SearchPanel|SearchPanel[^\n]*?"?(?:session|id)"?\s*[:=]\s*"([^"]+)"/.exec(sessions)
    const instances = session === null ? "" : text(await mcp.callTool({ name: "list_instances", arguments: { session: session[1] ?? session[2] } }))
    check(instances.includes("/SearchPanel"), `DevTools lists the case's instances${session === null ? " (no session id found in: " + sessions.slice(0, 300) + ")" : ""}`)

    // thecasebook's Log tab still pauses through its own registry.
    await page.locator('[data-tab="log"]').click()
    await page.locator('[data-testid="log-slider"]').fill("0")
    await frame.locator("[inert] [data-state]").waitFor({ timeout: 5_000 })
    check(true, "the Log tab pauses the frame with DevTools on")
    await page.locator('[data-testid="resume"]').click()
    await frame.locator("[inert]").waitFor({ state: "detached", timeout: 5_000 })

    const devtoolsShot = await snapshot(browser, vite.url)
    check(devtoolsShot.launcher === 0 || !devtoolsShot.visible, "snapshot frames hide the DevTools launcher")
    const a = PNG.sync.read(plainShot.png)
    const b = PNG.sync.read(devtoolsShot.png)
    const diff = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.1 })
    check(diff === 0, `a snapshot with DevTools on matches one without (${diff} pixels differ)`)

    await page.goto(vite.url + "/__workbench/SearchPanel/results")
    await page.waitForSelector("#root[data-workbench-ready]", { state: "attached", timeout: 20_000 })
    check(true, "the upstream workbench page still works")
    check(errors.length === 0, `no page errors${errors.length > 0 ? ": " + errors.join("; ") : ""}`)
    await page.close()
  } finally {
    await mcp.close().catch(() => {})
    await vite.stop()
  }
} catch (error) {
  failures.push(String(error))
  console.log("FAIL " + String(error))
} finally {
  await browser.close()
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll DevTools checks passed.")
