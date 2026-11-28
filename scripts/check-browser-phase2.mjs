// Phase 2 checks, run by check-browser.mjs on the same page: the Log tab
// (newest first, instance filter, stepping with Controllable.pause, Resume,
// Replay, Check replay), the Machine tab and the Problems tab.
export const phase2 = async ({ page, frame, frameReady, openCase, check, shots }) => {
  // Log tab.
  await openCase("SearchPanel/results")
  await page.locator('[data-tab="log"]').click()
  await page.locator('[data-testid="log"] .cb-log-row').first().waitFor({ timeout: 5_000 })
  const seqs = await page.locator('[data-testid="log"] .cb-seq').allInnerTexts()
  const numbers = seqs.map((s) => Number(s.slice(1)))
  check(numbers.length > 3 && numbers.every((n, i) => i === 0 || numbers[i - 1] > n), `log is newest first (${seqs.slice(0, 5).join(" ")})`)

  // The user types: these become DomEvent updates.
  await frame().locator("input").fill("layers")
  await page.locator('[data-testid="log"] .cb-log-summary', { hasText: "UpdatedQuery from DomEvent" }).first().waitFor({ timeout: 5_000 })
  check(true, "log streams new entries from the frame")

  // Filter by instance.
  const options = await page.locator('[data-testid="log-filter"] option').allInnerTexts()
  check(options.some((o) => o.includes("/SearchPanel")), `instance filter lists instances (${options.join(", ")})`)

  // Step to the first paintable entry: a frozen copy at the Mounted state.
  await page.locator('[data-testid="log-slider"]').fill("0")
  await frame().locator("[inert] [data-state]").waitFor({ timeout: 5_000 })
  const pausedState = await frame().locator("[inert] [data-state]").getAttribute("data-state")
  check(pausedState === "Idle", `slider paints the page at the first entry (${pausedState})`)
  check((await page.evaluate(() => location.hash)).includes("at="), "the paused entry is in the URL")
  const live = await frame().locator("#thecasebook-root:not([inert])").evaluate((el) => getComputedStyle(el).display)
  check(live === "none", "the live tree is hidden while paused")
  await page.screenshot({ path: shots + "gallery-log-tab.png" })

  await page.locator('[data-testid="resume"]').click()
  await frame().locator("[inert]").waitFor({ state: "detached", timeout: 5_000 })
  check((await frame().locator("input").inputValue()) === "layers", "resume shows the live page with what happened meanwhile")

  // Check replay: Story.fromLog on the recorded entries.
  await page.locator('[data-testid="check-replay"]').click()
  await page.locator('[data-testid="replay-result"]').waitFor({ timeout: 5_000 })
  const verdict = await page.locator('[data-testid="replay-result"]').innerText()
  check(verdict.startsWith("Reproduces."), `check replay: ${verdict}`)

  // Replay remounts and sends the recorded DOM messages again.
  await page.locator('[data-testid="replay"]').click()
  await frameReady()
  await page.waitForFunction(() => {
    const frame = document.querySelector("iframe.cb-frame")
    return frame?.contentDocument?.querySelector("input")?.value === "layers"
  }, null, { timeout: 5_000 })
  check(true, "replay remounts and resends the typed text")

  // Machine tab.
  await openCase("SearchPanel/failed")
  await page.locator('[data-tab="machine"]').click()
  await page.locator('[data-testid="machine"] .cb-state.is-active').waitFor({ timeout: 5_000 })
  const active = await page.locator('[data-testid="machine"] .cb-state.is-active').getAttribute("data-state")
  check(active === "Failed", `machine chart lights the active state (${active})`)
  check((await page.locator('[data-testid="machine"] .cb-state').count()) === 4, "machine chart draws every state")
  await page.screenshot({ path: shots + "gallery-machine-tab.png" })
  await page.locator('[data-testid="machine"] button[data-event="ClickedReset"][data-source="Failed"]').click()
  await page.locator('[data-testid="machine"] .cb-state.is-active[data-state="Idle"]').waitFor({ timeout: 5_000 })
  check((await frame().locator("[data-state]").getAttribute("data-state")) === "Idle", "a transition sends its message and the chart follows")
  check(
    await page.locator('[data-testid="machine"] button[data-event="FailedRunSearch"]').first().isDisabled(),
    "transitions not enabled in the current state are disabled"
  )

  // Problems.
  await openCase("Faulty/failsInView")
  await page.locator('[data-testid="problem-banner"]').waitFor({ timeout: 5_000 })
  await page.locator('[data-tab="problems"]').click()
  const failed = await page.locator('[data-testid="problems"]').innerText()
  check(failed.includes("failed") && failed.includes("Faulty failed to render on purpose"), "a Failed entry is a problem")
  await openCase("SearchPanel/missingService")
  await page.locator('[data-testid="problems"]', { hasText: "Service not found: search/RunSearch" }).waitFor({ timeout: 5_000 })
  check((await page.locator('[data-testid="problems"] .cb-badge').first().innerText()) === "service", "a missing service is reported as one")
  await page.screenshot({ path: shots + "gallery-problems-tab.png" })
  await openCase("Button/primary")
  check((await page.locator('[data-testid="problems"]').innerText()).includes("No problems."), "problems clear on the next case")
}
