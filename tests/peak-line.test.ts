import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { renderSidebarLine } from "../src/peak-line"

/** Trimmed capture of https://opencode.ai/v2/docs/console/go/ as served on 2026-10-14. */
const PAGE = readFileSync(fileURLToPath(new URL("./fixtures/console-go.html", import.meta.url)), "utf8")

/** A cache entry an hour old is comfortably fresh. */
const FRESH_MS = 60 * 60 * 1000

/** Monday 12 October 2026, the weekday the captured page describes. */
const MONDAY = "2026-10-12"

function lineAt(iso: string, body: string | null = PAGE, cacheAgeMs: number | null = FRESH_MS) {
  return renderSidebarLine({ body, now: new Date(iso), cacheAgeMs })
}

describe("state evaluation", () => {
  test("a moment inside the first peak window reads peak with the time left in it", () => {
    expect(lineAt(`${MONDAY}T02:16:00Z`)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("a moment inside the second peak window reads peak with the time left in it", () => {
    expect(lineAt(`${MONDAY}T07:30:00Z`)).toBe("DeepSeek: peak (2h 30m)")
  })

  test("the instant a window opens is already peak", () => {
    expect(lineAt(`${MONDAY}T01:00:00Z`)).toBe("DeepSeek: peak (3h 00m)")
    expect(lineAt(`${MONDAY}T06:00:00Z`)).toBe("DeepSeek: peak (4h 00m)")
  })

  test("the instant a window closes is already off-peak, counting to the next window", () => {
    expect(lineAt(`${MONDAY}T04:00:00Z`)).toBe("DeepSeek: off-peak (6h 00m)")
    expect(lineAt(`${MONDAY}T10:00:00Z`)).toBe("DeepSeek: off-peak (18h 00m)")
  })

  test("the gap between the two windows is off-peak, counting to the end of the second", () => {
    expect(lineAt(`${MONDAY}T05:00:00Z`)).toBe("DeepSeek: off-peak (5h 00m)")
  })

  test("before the first window of the day, off-peak counts to the end of that window", () => {
    expect(lineAt(`${MONDAY}T00:30:00Z`)).toBe("DeepSeek: off-peak (3h 30m)")
  })

  test("late in the weekday, off-peak counts across midnight to tomorrow morning", () => {
    expect(lineAt(`${MONDAY}T13:00:00Z`)).toBe("DeepSeek: off-peak (15h 00m)")
  })
})

describe("off-peak across the weekend", () => {
  // Saturday 17 and Sunday 18 October 2026. The captured page says weekends are
  // off-peak, so the countdown must skip them rather than land inside one.

  test("on a Saturday, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-17T12:00:00Z")).toBe("DeepSeek: off-peak (40h 00m)")
  })

  test("on a Sunday, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-18T09:00:00Z")).toBe("DeepSeek: off-peak (19h 00m)")
  })

  test("on a Sunday evening, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-18T23:30:00Z")).toBe("DeepSeek: off-peak (4h 30m)")
  })

  test("on a Friday evening, off-peak skips the whole weekend and counts to Monday", () => {
    expect(lineAt("2026-10-16T23:00:00Z")).toBe("DeepSeek: off-peak (53h 00m)")
  })
})