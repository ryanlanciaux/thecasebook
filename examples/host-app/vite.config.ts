import tailwindcss from "@tailwindcss/vite"
import { thecasebook } from "thecasebook/vite"
import { defineConfig } from "vite"

// THECASEBOOK=off runs the app without the gallery. scripts/check-isolation.mjs
// uses it to compare the app with and without the plugin.
const withThecasebook = process.env.THECASEBOOK !== "off"

export default defineConfig({
  plugins: [
    tailwindcss(),
    withThecasebook && thecasebook({ cases: "/src/**/*.cases.ts", setup: "/src/styles.css" })
  ],
  server: { port: 5310, strictPort: true }
})
