// Bundles the TUI entry for publication. The host resolves @opencode/plugin,
// @opentui/* and solid-js at runtime, so they stay external: a second copy of
// solid-js or the OpenTUI runtime would break the renderer's context.
import { build } from "esbuild"
import { solidPlugin } from "esbuild-plugin-solid"

const external = ["@opencode/plugin", "@opentui/core", "@opentui/solid", "solid-js", "solid-js/*"]

await build({
  entryPoints: ["src/tui.tsx"],
  outfile: "dist/tui.js",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  jsx: "preserve",
  plugins: [solidPlugin()],
  external,
  banner: {
    js: "// SPDX-License-Identifier: WTFPL",
  },
})

console.log("built dist/tui.js")