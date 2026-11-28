import { DevToolsVite } from "@effect/ui-devtools/node"
import tailwindcss from "@tailwindcss/vite"
import { casebook } from "casebook/vite"
import { defineConfig } from "vite"

// The app with Effect UI DevTools and Casebook in one dev server, for
// scripts/check-devtools.mjs. The DevTools server uses port 5319 so it stays
// in this repo's port range.
export default defineConfig({
  plugins: [
    tailwindcss(),
    DevToolsVite.plugin({ port: 5319, workbench: { cases: "/src/**/*.cases.ts", setup: "/src/styles.css" } }),
    casebook({ cases: "/src/**/*.cases.ts", setup: "/src/styles.css" })
  ]
})
