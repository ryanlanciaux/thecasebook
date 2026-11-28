import { cli } from "../content/cli.ts"
import { devtools } from "../content/devtools.ts"
import { gallery } from "../content/gallery.ts"
import { gettingStarted } from "../content/getting-started.ts"
import { home } from "../content/home.ts"
import { install } from "../content/install.ts"
import { mcp } from "../content/mcp.ts"
import { vitePlugin } from "../content/vite-plugin.ts"
import { writingCases } from "../content/writing-cases.ts"
import type { Page } from "./pages.ts"

/** The pages in quick-links order. */
export const pages: ReadonlyArray<Page> = [home, gettingStarted, install, vitePlugin, writingCases, gallery, cli, mcp, devtools]
