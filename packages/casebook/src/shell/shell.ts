/**
 * The shell page's entry: mounts the gallery into `#thecasebook`.
 */
import { MessageLog } from "@effect/ui"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { makeShell } from "./Gallery.ts"

// The shell's own log and controls. Giving it its own, instead of the
// defaults, keeps Effect UI DevTools (when the app runs it) from inspecting
// the shell. The cases in the frames are what DevTools should see.
const quiet: MessageLog.MessageLog = { enabled: false, record: () => {} }
const unregistered = () => {}

export const runShell = (config: { readonly base: string }): void => {
  const Shell = makeShell(config.base)
  Layer.launch(BrowserHost.mount(Shell, {}, document.getElementById("thecasebook")!)).pipe(
    Effect.provideService(MessageLog.MessageLog, quiet),
    Effect.provideService(BrowserHost.Controllables, { register: () => unregistered }),
    Effect.runFork
  )
}
