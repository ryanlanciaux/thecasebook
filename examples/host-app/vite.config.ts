import tailwindcss from "@tailwindcss/vite"
import { casebook } from "casebook/vite"
import { defineConfig } from "vite"

// CASEBOOK=off runs the app without the gallery. scripts/check-isolation.mjs
// uses it to compare the app with and without the plugin.
const withCasebook = process.env.CASEBOOK !== "off"

export default defineConfig({
  plugins: [
    tailwindcss(),
    withCasebook && casebook({ cases: "/src/**/*.cases.ts", setup: "/src/styles.css" })
  ],
  server: { port: 5310, strictPort: true }
})
