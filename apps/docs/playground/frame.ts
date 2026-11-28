// The frame page, the same entry the thecasebook() Vite plugin serves in a dev server.
// The page is served for every /playground/frame/<Component>/<key> path.
import "./styles.css"
import { runFrame } from "thecasebook/frame"

runFrame(import.meta.glob("/playground/cases/*.cases.ts"), { base: "/playground/", theme: {} })
