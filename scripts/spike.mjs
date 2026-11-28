// Runs the Phase 0 spike page in Chromium and prints what each experiment saw.
import { launch, startVite } from "./lib.mjs"

const vite = await startVite(5312)
const browser = await launch()
try {
  const page = await browser.newPage()
  const logs = []
  page.on("console", (m) => logs.push(m.type() + ": " + m.text()))
  page.on("pageerror", (e) => logs.push("pageerror: " + e))
  await page.goto(vite.url + "/spike/nested-model.html")
  await page.waitForFunction(() => window.__spike !== undefined, null, { timeout: 30_000 })
  console.log(JSON.stringify(await page.evaluate(() => window.__spike), null, 2))
  if (logs.length > 0) console.log("console:\n" + logs.join("\n"))
} finally {
  await browser.close()
  await vite.stop()
}
