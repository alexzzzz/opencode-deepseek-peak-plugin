import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { renderSidebarLine } from "../src/peak-line"

/** Trimmed capture of https://opencode.ai/v2/docs/console/go/ as served on 2026-10-14. */
const PAGE = readFileSync(fileURLToPath(new URL("./fixtures/console-go.html", import.meta.url)), "utf8")

/** A cache entry an hour old is comfortably fresh. */
const FRESH_MS = 60 * 60 * 1000

test("a moment inside the first peak window reads peak with the time left in it", () => {
  expect(
    renderSidebarLine({
      body: PAGE,
      now: new Date("2026-10-12T02:16:00Z"),
      cacheAgeMs: FRESH_MS,
    }),
  ).toBe("DeepSeek: peak (1h 44m)")
})