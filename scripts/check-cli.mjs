// Checks thecasebook's CLI in the example app: list, render (with --json,
// --at and --send), the exit codes for bad input, and dev.
//
// Run: pnpm check:cli
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { PNG } from "pngjs"
import { hostApp } from "./lib.mjs"

const failures = []
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`)
  if (!ok) failures.push(what)
}

const cli = (...args) => spawnSync("node_modules/.bin/thecasebook", args, { cwd: hostApp, encoding: "utf8" })
const dir = mkdtempSync(join(tmpdir(), "thecasebook-cli-"))
try {
  const list = cli("list", "--json")
  const cases = JSON.parse(list.stdout)
  check(list.status === 0 && cases.length === 22, `list --json prints ${cases.length} cases`)

  const out = join(dir, "dark.png")
  const render = cli("render", "ThemeSelect/open", "--theme", "dark", "--device", "390x844", "--out", out, "--json")
  const report = JSON.parse(render.stdout)
  const png = PNG.sync.read(readFileSync(out))
  check(render.status === 0 && report.status === "ok" && report.model.open === true, "render --json reports the Model")
  check(png.width === 390 && png.height === 844, `render writes a PNG at the custom size (${png.width}x${png.height})`)

  const at = cli("render", "SearchPanel/results", "--at", "2", "--out", join(dir, "at.png"), "--json")
  check(at.status === 0 && JSON.parse(at.stdout).at === 2, "render --at paints the page at a log entry")

  const send = cli(
    "render", "ProfileForm/filled", "--out", join(dir, "send.png"), "--json",
    "--send", JSON.stringify([{ _tag: "UpdatedNote", note: "from the CLI" }, { _tag: "ClickedSubmit" }])
  )
  const sent = JSON.parse(send.stdout)
  check(send.status === 0 && sent.model.note === "from the CLI" && sent.model.submitted === true, "render --send sends messages first")

  check(cli("render", "Nope/x", "--out", join(dir, "nope.png")).status === 1, "render of an unknown case exits 1")
  check(cli("render", "Button/primary", "--send", '[{"_tag":"Nope"}]', "--out", join(dir, "bad.png")).status === 1, "render --send with a bad message exits 1")
  check(cli("render", "Button/primary", "--device", "fridge").status === 1, "an unknown device exits 1")
  check(cli("frobnicate").status === 1, "an unknown command exits 1")

  // dev runs until SIGINT and serves the gallery.
  const dev = spawn("node_modules/.bin/thecasebook", ["dev", "--port", "5317"], { cwd: hostApp, stdio: ["ignore", "pipe", "pipe"] })
  let output = ""
  dev.stdout.on("data", (d) => (output += d))
  for (let i = 0; i < 80 && !output.includes("thecasebook:"); i++) await sleep(100)
  const shell = await fetch("http://127.0.0.1:5317/__thecasebook/").then((r) => r.text(), () => "")
  check(shell.includes("thecasebook/shell-entry"), "dev serves the gallery")
  dev.kill("SIGINT")
  for (let i = 0; i < 50 && dev.exitCode === null; i++) await sleep(100)
  check(dev.exitCode === 0, `dev exits on SIGINT (exit ${dev.exitCode})`)
  if (dev.exitCode === null) dev.kill("SIGKILL")
} finally {
  rmSync(dir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.log(`\n${failures.length} check(s) failed.`)
  process.exit(1)
}
console.log("\nAll CLI checks passed.")
