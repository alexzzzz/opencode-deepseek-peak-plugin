// OpenCode loads plugins against Solid's client runtime. Bun's default `node`
// condition would otherwise resolve bare `solid-js` imports to the
// non-reactive server build, so tests must pin the same client runtime the host
// supplies.
import { mock } from "bun:test"

// @ts-expect-error solid-js exposes ./dist/* at runtime without declarations; types live at the package root.
const solidClient = await import("solid-js/dist/solid.js")
mock.module("solid-js", () => solidClient)
