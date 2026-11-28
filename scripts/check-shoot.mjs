// Visual regression check of `thecasebook shoot` on the example app:
//
// 1. shoot --update writes a baseline.
// 2. shoot --diff passes.
// 3. shoot --diff passes again.
// 4. After a deliberate change to the app's CSS, shoot --diff fails with
//    mismatches. The CSS is restored afterwards, even on failure.
//
// Run: pnpm check:shoot
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { hostApp } from "./lib.mjs"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const dir = mkdtempSync(join(tmpdir(), "thecasebook-shoot-"))
const baseline = join(dir, "baseline")
const shoot = (...args) => {
  const started = Date.now()
  const run = spawnSync("node_modules/.bin/thecasebook", ["shoot", "--out", join(dir, "shots"), "--diff", baseline, ...args], {
    cwd: hostApp,
    encoding: "utf8"
  })
  const summary = run.stdout.trim().split("\n").at(-1)
  const report = JSON.parse(readFileSync(join(dir, "shots", "report.json"), "utf8"))
  console.log(`     thecasebook shoot ${args.join(" ")} -> exit ${run.status} in ${((Date.now() - started) / 1000).toFixed(1)}s: ${summary}`)
  if (run.status !== 0 && run.status !== 1) console.log(run.stderr)
  return { status: run.status, report }
}

const css = join(hostApp, "src/styles.css")
const original = readFileSync(css, "utf8")
try {
  const first = shoot("--update")
  check(first.status === 0 && first.report.summary.updated === first.report.summary.total, "shoot --update writes the baseline")
  const second = shoot()
  check(second.status === 0 && second.report.summary.mismatch === 0, "shoot --diff passes")
  const third = shoot()
  check(third.status === 0 && third.report.summary.mismatch === 0, "shoot --diff passes a second time")

  writeFileSync(css, original.replace("--primary: oklch(0.55 0.2 265);", "--primary: oklch(0.6 0.22 25);"))
  check(readFileSync(css, "utf8") !== original, "the deliberate CSS change is in place")
  const changed = shoot("--only", "Button/*")
  const mismatched = changed.report.shots.filter((s) => s.status === "mismatch")
  check(changed.status === 1 && mismatched.length > 0, `shoot --diff fails after the CSS change (${mismatched.length} mismatches)`)
  check(mismatched.every((s) => s.diffFile !== undefined), "each mismatch has a diff image")
  const missing = shoot("--only", "Button/primary", "--themes", "light", "--devices", "390x844")
  check(missing.status === 1 && missing.report.summary.missingBaseline === 1, "a shot without a baseline fails")
} finally {
  writeFileSync(css, original)
  check(readFileSync(css, "utf8") === original, "the CSS is restored")
  rmSync(dir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll shoot checks passed.")
