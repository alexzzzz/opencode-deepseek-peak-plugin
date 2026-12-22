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

// Load the artifact the host will load. A bundle compiled for the DOM imports
// `template` from `solid-js/web` and throws during evaluation, which is exactly
// how this package once shipped a broken entry: the build succeeded, so only a
// reader of the running TUI ever saw the failure. Importing here turns that
// into a failed build.
const bundle = await import(new URL("./dist/tui.js", import.meta.url).href)
if (bundle.default?.id === undefined || typeof bundle.default.setup !== "function") {
  throw new Error("dist/tui.js loaded without a plugin definition; the bundle is not loadable by the host")
}
console.log("dist/tui.js loads")

// The no-op server entry lets the server list the package for updates. Build it
// with the same externals, then load it so a broken server entry fails here.
await build({
  entryPoints: ["src/server.ts"],
  outfile: "dist/server.js",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  external,
  banner: {
    js: "// SPDX-License-Identifier: WTFPL",
  },
})

const server = await import(new URL("./dist/server.js", import.meta.url).href)
if (server.default?.id === undefined || typeof server.default.setup !== "function") {
  throw new Error("dist/server.js loaded without a plugin definition; the bundle is not loadable by the host")
}
console.log("dist/server.js loads")

