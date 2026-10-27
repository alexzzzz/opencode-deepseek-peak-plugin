// Bundles the TUI entry for publication. The host resolves @opencode/plugin,
// @opentui/* and solid-js at runtime, so they stay external: a second copy of
// solid-js or the OpenTUI runtime would break the renderer's context.
//
// JSX compiles against the OpenTUI runtime, never the DOM one. babel-preset-
// solid's default `generate: "dom"` output imports `template` from
// `solid-js/web` and calls it at module scope; the host resolves that specifier
// to `web/dist/server.js`, whose stub throws "Client-only API called on the
// server side" during import, so the plugin never reaches setup. esbuild's
// automatic transform reads the `@jsxImportSource` pragma at the top of the TSX
// and emits `@opentui/solid/jsx-runtime` calls, which the host supplies.
import { build } from "esbuild"

const external = ["@opencode/plugin", "@opentui/core", "@opentui/solid", "solid-js", "solid-js/*"]

await build({
  entryPoints: ["src/tui.tsx"],
  outfile: "dist/tui.js",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  jsx: "automatic",
  jsxImportSource: "@opentui/solid",
  external,
  banner: {
    js: "// SPDX-License-Identifier: WTFPL",
  },
})

console.log("built dist/tui.js")
