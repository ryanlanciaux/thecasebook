/**
 * `thecasebook shoot`: every case x theme x device, a report.json, and a pixel
 * diff against a baseline folder.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"
import type { Browser, Page } from "playwright"
import type { Device } from "../devices.ts"
import type { Theme } from "../url.ts"
import { deviceOrThrow, globMatch, newPage, readCatalog, renderCase, type Server, shotName } from "./runtime.ts"

export interface ShootOptions {
  readonly out: string
  readonly diff: string | undefined
  readonly update: boolean
  readonly tolerance: number
  readonly only: ReadonlyArray<string>
  readonly themes: ReadonlyArray<Theme>
  readonly devices: ReadonlyArray<string>
  /** Pages rendering at once. Default 2. */
  readonly concurrency?: number | undefined
}

export type ShotStatus = "ok" | "problems" | "timeout" | "error" | "mismatch" | "missingBaseline" | "updated"

export interface Shot {
  readonly id: string
  readonly theme: Theme
  readonly device: string
  readonly file: string
  readonly status: ShotStatus
  readonly problems: ReadonlyArray<string>
  readonly diffPixels?: number | undefined
  readonly diffRatio?: number | undefined
  readonly diffFile?: string | undefined
}

export interface ShootReport {
  readonly options: {
    readonly themes: ReadonlyArray<Theme>
    readonly devices: ReadonlyArray<string>
    readonly tolerance: number
    readonly diff: string | null
    readonly update: boolean
  }
  readonly shots: ReadonlyArray<Shot>
  readonly summary: Readonly<Record<ShotStatus, number>> & { readonly total: number; readonly failed: number }
}

/** Compares two PNGs. Returns the different pixels and a diff image, or a size mismatch. */
export const comparePng = (actual: Buffer, expected: Buffer) => {
  const a = PNG.sync.read(actual)
  const b = PNG.sync.read(expected)
  if (a.width !== b.width || a.height !== b.height) {
    return { sameSize: false as const, pixels: a.width * a.height, ratio: 1, diff: undefined }
  }
  const diff = new PNG({ width: a.width, height: a.height })
  const pixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 })
  return { sameSize: true as const, pixels, ratio: pixels / (a.width * a.height), diff: PNG.sync.write(diff) }
}

const failing: ReadonlyArray<ShotStatus> = ["timeout", "error", "mismatch", "missingBaseline"]

export const shoot = async (browser: Browser, server: Server, options: ShootOptions, log: (line: string) => void): Promise<ShootReport> => {
  const out = resolve(options.out)
  mkdirSync(out, { recursive: true })
  const baseline = options.diff === undefined ? undefined : resolve(options.diff)
  if (baseline !== undefined) mkdirSync(baseline, { recursive: true })
  const devices = options.devices.map(deviceOrThrow)
  const catalog = await readCatalog(browser, server)
  const cases = catalog.filter((info) => options.only.length === 0 || options.only.some((pattern) => globMatch(pattern, info.id)))
  const tasks: Array<{ readonly index: number; readonly id: string; readonly theme: Theme; readonly device: Device }> = []
  for (const info of cases) {
    for (const theme of options.themes) {
      for (const device of devices) tasks.push({ index: tasks.length, id: info.id, theme, device })
    }
  }
  const results: Array<Shot | undefined> = tasks.map(() => undefined)
  const one = async (task: (typeof tasks)[number], page: Page): Promise<Shot> => {
    const { id, theme, device } = task
    const file = shotName(id, theme, device.id)
    const path = join(out, file)
    try {
      const { png, report } = await renderCase(browser, server, id, theme, device, { page })
      writeFileSync(path, png)
      const problems = report.problems.map((p) => `${p.kind}: ${p.message}`)
      let status: ShotStatus = report.status === "timeout"
        ? "timeout"
        : report.status === "ok"
        ? "ok"
        : report.status === "notFound"
        ? "error"
        : "problems"
      let diffPixels: number | undefined
      let diffRatio: number | undefined
      let diffFile: string | undefined
      if (baseline !== undefined && status !== "timeout" && status !== "error") {
        const expectedPath = join(baseline, file)
        if (options.update) {
          copyFileSync(path, expectedPath)
          status = "updated"
        } else if (!existsSync(expectedPath)) {
          status = "missingBaseline"
        } else {
          const compared = comparePng(png, readFileSync(expectedPath))
          diffPixels = compared.pixels
          diffRatio = compared.ratio
          if (!compared.sameSize || compared.ratio > options.tolerance) {
            status = "mismatch"
            if (compared.diff !== undefined) {
              diffFile = file.replace(/\.png$/, ".diff.png")
              writeFileSync(join(out, diffFile), compared.diff)
            }
          }
        }
      }
      return { id, theme, device: device.id, file, status, problems, diffPixels, diffRatio, diffFile }
    } catch (error) {
      return { id, theme, device: device.id, file, status: "error", problems: [String(error)] }
    }
  }
  // Each worker keeps one page per theme and device, and takes the next task.
  let next = 0
  const worker = async () => {
    const pages = new Map<string, Page>()
    try {
      while (next < tasks.length) {
        const task = tasks[next++]!
        const key = task.theme + "|" + task.device.id
        let page = pages.get(key)
        if (page === undefined) pages.set(key, (page = await newPage(browser, task.device, task.theme)))
        const shot = await one(task, page)
        results[task.index] = shot
        const extra = shot.diffPixels === undefined ? "" : ` (${shot.diffPixels} px, ${((shot.diffRatio ?? 0) * 100).toFixed(3)}%)`
        log(`${shot.status.padEnd(15)} ${shot.file}${extra}`)
      }
    } finally {
      for (const page of pages.values()) await page.close()
    }
  }
  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 2))
  await Promise.all(Array.from({ length: concurrency }, worker))
  const shots = results.filter((shot): shot is Shot => shot !== undefined)
  const summary = {
    ok: 0,
    problems: 0,
    timeout: 0,
    error: 0,
    mismatch: 0,
    missingBaseline: 0,
    updated: 0,
    total: shots.length,
    failed: shots.filter((s) => failing.includes(s.status)).length
  }
  for (const shot of shots) summary[shot.status]++
  const report: ShootReport = {
    options: {
      themes: options.themes,
      devices: options.devices,
      tolerance: options.tolerance,
      diff: baseline ?? null,
      update: options.update
    },
    shots,
    summary
  }
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n")
  return report
}
