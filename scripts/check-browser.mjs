// Real browser check of the gallery: starts the example host app's Vite dev
// server, drives the shell in headless Chromium, checks what the frame shows
// and saves screenshots to .shots/gallery-*.png.
//
// Run: pnpm check:browser
import { mkdirSync } from "node:fs"
import { phase2 } from "./check-browser-phase2.mjs"
import { launch, repo, startVite } from "./lib.mjs"

const shots = repo + ".shots/"
mkdirSync(shots, { recursive: true })

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const vite = await startVite(5313)
const browser = await launch()
const errors = []
try {
  // The gallery screenshots are taken from this page: 1600x1000 at device
  // pixel ratio 2, so the stage has room and the PNGs are sharp.
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, colorScheme: "light" })
  page.on("pageerror", (e) => errors.push(String(e)))
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text())
  })
  const frame = () => page.frameLocator("iframe.cb-frame")
  const frameReady = async () => {
    await page.waitForSelector('iframe.cb-frame[data-ready="true"]', { timeout: 20_000 })
    await frame().locator("html[data-thecasebook-ready]").waitFor({ state: "attached", timeout: 20_000 })
  }
  const openCase = async (id) => {
    await page.locator(`[data-case="${id}"]`).click()
    await page.waitForFunction((id) => location.hash.startsWith("#/" + id), id)
    await frameReady()
  }

  // 1. The gallery opens on the first case.
  await page.goto(vite.url + "/__thecasebook/")
  await frameReady()
  check((await page.locator(".cb-case").count()) >= 19, "sidebar lists every case")
  check(/^#\/Button\/primary/.test(await page.evaluate(() => location.hash)), "first case is selected and in the URL")
  check((await frame().locator("button").innerText()) === "Save changes", "frame shows Button/primary")
  await page.screenshot({ path: shots + "gallery-desktop-light.png" })

  // 2. Search with "/" and pick with the keyboard.
  await page.locator("body").press("/")
  check(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") === "search"), "/ focuses the search")
  await page.keyboard.type("search panel")
  check((await page.locator(".cb-case").count()) === 5, "search filters the list to the search panel cases")
  check((await page.locator(".cb-component-title").allInnerTexts()).filter((t) => t === "Search panel").length === 1, "a component shows once in the sidebar")
  await page.keyboard.press("ArrowDown")
  await page.waitForFunction(() => location.hash.startsWith("#/SearchPanel/idle"))
  await frameReady()
  check(true, "ArrowDown selects the first match")
  await page.keyboard.press("ArrowDown")
  await page.waitForFunction(() => location.hash.startsWith("#/SearchPanel/loading"))
  await frameReady()
  check((await frame().locator("[data-state]").getAttribute("data-state")) === "Loading", "SearchPanel/loading starts from its Model")
  await page.keyboard.press("ArrowUp")
  await page.waitForFunction(() => location.hash.startsWith("#/SearchPanel/idle"))
  await frameReady()
  check(true, "ArrowUp moves back")
  await page.locator('[data-chip="loading"]').click()
  await frameReady()
  await page.locator('[data-testid="search"]').fill("")

  // 3. Chips switch between a component's cases.
  await page.locator('[data-chip="failed"]').click()
  await frameReady()
  check((await frame().locator("[role=alert]").innerText()).includes("offline"), "chip opens SearchPanel/failed")

  // 4. Theme toggle reaches the frame's <html>.
  await page.locator('[data-testid="theme-toggle"]').click()
  await frame().locator("html.dark").waitFor({ state: "attached", timeout: 5_000 })
  check(true, "theme toggle sets .dark in the frame")
  check((await page.evaluate(() => location.hash)).includes("theme=dark"), "theme is in the URL")
  // The shell follows prefers-color-scheme while its own theme is "system".
  await page.emulateMedia({ colorScheme: "dark" })
  check(
    (await page.locator(".cb-app").evaluate((el) => getComputedStyle(el).colorScheme)) === "dark",
    "the shell follows prefers-color-scheme"
  )
  await page.screenshot({ path: shots + "gallery-desktop-dark.png" })
  await page.emulateMedia({ colorScheme: "light" })

  // 5. Device picker sizes the iframe to the device and scales it.
  await page.locator('[data-testid="device"]').selectOption("iphone-16-pro")
  await page.waitForFunction(() => location.hash.includes("device=iphone-16-pro"))
  const size = await page.locator("iframe.cb-frame").evaluate((el) => ({ w: el.style.width, h: el.style.height, t: el.style.transform }))
  check(size.w === "402px" && size.h === "874px", `iframe is 402x874 (${size.w} x ${size.h}, ${size.t})`)
  const inner = await frame().locator("html").evaluate(() => [innerWidth, innerHeight])
  check(inner[0] === 402 && inner[1] === 874, `frame viewport is 402x874 (${inner})`)
  await page.screenshot({ path: shots + "gallery-phone-frame.png" })

  // 6. Reload keeps the view.
  await page.reload()
  await frameReady()
  check((await page.evaluate(() => location.hash)).startsWith("#/SearchPanel/failed"), "reload keeps the case")
  check((await frame().locator("html").getAttribute("class"))?.includes("dark") === true, "reload keeps the theme")
  check((await page.locator("iframe.cb-frame").evaluate((el) => el.style.width)) === "402px", "reload keeps the device")

  // 7. A shared link opens the same view in a fresh page.
  const link = await page.evaluate(() => location.href)
  const other = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  let frameLoads = 0
  other.on("framenavigated", (f) => {
    if (f !== other.mainFrame() && f.url().includes("/__thecasebook/frame/")) frameLoads++
  })
  await other.goto(link)
  await other.waitForSelector('iframe.cb-frame[data-ready="true"]', { timeout: 20_000 })
  await other.frameLocator("iframe.cb-frame").locator("[role=alert]").waitFor({ timeout: 10_000 })
  check((await other.evaluate(() => location.hash)) === new URL(link).hash, "shared link opens the same case")
  // The case list arriving re-renders the stage; the iframe must survive it.
  await other.waitForTimeout(500)
  check(frameLoads === 1, `opening a link loads the frame document once (${frameLoads})`)
  await other.close()

  // 8. Controls edit the mounted case live.
  await page.locator('[data-testid="theme-toggle"]').click()
  await page.locator('[data-testid="device"]').selectOption("desktop")
  await openCase("ProfileForm/filled")
  await page.locator('[data-control="name"] input').fill("Grace Hopper")
  await frame().locator("h2", { hasText: "Grace Hopper" }).waitFor({ timeout: 5_000 })
  check(true, "editing a text control changes the frame")
  await page.locator('[data-control="plan"] select').selectOption({ label: "team" })
  await frame().locator('[data-field="Plan"]', { hasText: "team" }).waitFor({ timeout: 5_000 })
  check(true, "a literal union select changes the frame")
  await page.locator('[data-control="subscribed"] input').click()
  await frame().locator('[data-field="Newsletter"]', { hasText: "Not subscribed" }).waitFor({ timeout: 5_000 })
  check(true, "a switch changes the frame")
  await page.locator('[data-control="address.city"] input').fill("Arlington")
  await frame().locator('[data-field="City"]', { hasText: "Arlington" }).waitFor({ timeout: 5_000 })
  check(true, "a nested struct field changes the frame")
  await page.locator('[data-control="tags"] textarea').fill('["navy", 7]')
  await page.locator('[role="alert"].cb-error').waitFor({ timeout: 5_000 })
  check(true, "a JSON field that fails the Schema shows an error")
  await page.locator('[data-control="tags"] textarea').fill('["navy", "cobol"]')
  await frame().locator('[data-field="Tags"]', { hasText: "navy, cobol" }).waitFor({ timeout: 5_000 })
  check((await page.locator('[role="alert"].cb-error').count()) === 0, "a valid JSON field applies and clears the error")
  await page.locator('[data-control="nickname"] input[type=checkbox]').check()
  await page.locator('[data-control="nickname"] input[type=text]').fill("Amazing")
  await frame().locator("h2", { hasText: "Grace Hopper (Amazing)" }).waitFor({ timeout: 5_000 })
  check(true, "an optional field can be set")
  await page.screenshot({ path: shots + "gallery-controls-tab.png" })

  // 9. Save as case shows a Case.make entry.
  await page.locator('[data-testid="save-case"]').click()
  await page.locator('[data-testid="snippet"]').waitFor({ timeout: 5_000 })
  const snippet = await page.locator('[data-testid="snippet"] pre').innerText()
  check(snippet.startsWith("filledCopy: {") && snippet.includes('name: "Grace Hopper"') && snippet.includes("model:"), "save as case writes the entry")

  // 10. Reset restores the declared props.
  await page.locator('[data-testid="reset"]').click()
  await frame().locator("h2", { hasText: "Ada Lovelace" }).waitFor({ timeout: 5_000 })
  check((await page.locator('[data-control="name"] input').inputValue()) === "Ada Lovelace", "reset restores the declared props")

  // 11. Model tab: live tree, then restart from an edited Model.
  await openCase("SearchPanel/idle")
  await page.locator('[data-tab="model"]').click()
  await frame().locator("input").fill("effect")
  await page.locator('[data-testid="model-tree"]', { hasText: '"effect"' }).waitFor({ timeout: 5_000 })
  check(true, "the Model tab follows the live Model")
  await page.locator('[data-testid="edit-model"]').click()
  const edited = JSON.stringify({
    path: "",
    value: { _tag: "", draft: "edited" },
    state: { path: "Ready", value: { _tag: "Ready", query: "edited", items: ["from the Model tab"] } }
  }, null, 2)
  await page.locator('[data-testid="model-editor"]').fill(edited)
  await page.locator('[data-testid="apply-model"]').click()
  await frame().locator("li", { hasText: "from the Model tab" }).waitFor({ timeout: 5_000 })
  check(true, "restarting from an edited Model remounts the case")
  await page.locator('[data-testid="edit-model"]').click()
  await page.locator('[data-testid="model-editor"]').fill('{ "path": "", "state": { "path": "Nowhere" } }')
  await page.locator('[data-testid="apply-model"]').click()
  await page.locator('[role="alert"].cb-error').waitFor({ timeout: 5_000 })
  check(true, "a Model that fails the Schema is rejected")
  await page.locator(".cb-btn", { hasText: "Cancel" }).click()
  await page.screenshot({ path: shots + "gallery-model-tab.png" })

  // 12. A wrapped page case starts its nested component from its Model.
  await openCase("AccountPage/confirmSignOut")
  check((await frame().locator("[data-tab]").getAttribute("data-tab")) === "security", "wrapped case starts nested component from its Model")
  check((await frame().getByText("Sign out now?").count()) === 1, "wrapped case shows the Model's confirmation")

  // Phase 2: Log, Machine and Problems tabs.
  await phase2({ page, frame, frameReady, openCase, check, shots })

  check(errors.length === 0, `no page errors${errors.length > 0 ? ":\n  " + errors.join("\n  ") : ""}`)
} catch (error) {
  failures.push(String(error))
  console.log("FAIL " + String(error))
} finally {
  await browser.close()
  await vite.stop()
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll browser checks passed. Screenshots in .shots/")
