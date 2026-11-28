// The gallery shell, the same entry the thecasebook() Vite plugin serves in a dev server.
import "thecasebook/shell.css"
import { runShell } from "thecasebook/shell"

runShell({ base: "/playground/" })
