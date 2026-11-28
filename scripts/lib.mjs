// Shared helpers for the check scripts: start a Vite dev server for the
// example host app and launch Chromium.
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"

export const repo = fileURLToPath(new URL("..", import.meta.url))
export const hostApp = repo + "examples/host-app"

export const chromiumPath = () =>
  process.env.CHROMIUM ?? (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined)

export const launch = () =>
  chromium.launch({ executablePath: chromiumPath(), headless: true, args: ["--force-color-profile=srgb"] })

/** Starts `vite` in the host app on `port`, with extra env and args, and waits for it. */
export const startVite = async (port, env = {}, args = []) => {
  const child = spawn("node_modules/.bin/vite", ["--port", String(port), "--strictPort", "--host", "127.0.0.1", ...args], {
    cwd: hostApp,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"]
  })
  let output = ""
  child.stdout.on("data", (d) => (output += d))
  child.stderr.on("data", (d) => (output += d))
  const url = `http://127.0.0.1:${port}`
  let ready = false
  for (let i = 0; i < 200 && !ready; i++) {
    if (child.exitCode !== null) throw new Error("vite exited:\n" + output)
    try {
      ready = (await fetch(url + "/")).ok
    } catch {}
    if (!ready) await sleep(150)
  }
  if (!ready) {
    child.kill("SIGKILL")
    throw new Error("vite did not start:\n" + output)
  }
  return {
    url,
    output: () => output,
    stop: async () => {
      if (child.exitCode !== null) return
      child.kill("SIGTERM")
      for (let i = 0; i < 40 && child.exitCode === null; i++) await sleep(50)
      if (child.exitCode === null) child.kill("SIGKILL")
    }
  }
}
