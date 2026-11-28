import { resolve } from "node:path"
import { defineConfig } from "vite"
import { docsPages } from "./plugins/pages.ts"

export default defineConfig({
  plugins: [docsPages()],
  optimizeDeps: {
    include: ["@effect/ui", "@effect/ui/html", "@effect/ui/testing", "@effect/ui/html/testing", "effect"]
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        playground: resolve(import.meta.dirname, "playground/index.html"),
        frame: resolve(import.meta.dirname, "playground/frame/index.html")
      }
    }
  }
})
