import { describe, expect, test } from "bun:test"

import { msUntilNextUtcMinuteBoundary } from "../src/tick-schedule"

describe("next UTC minute boundary delay", () => {
  const cases: readonly (readonly [string, string, number])[] = [
    ["ten seconds before the opening boundary", "2026-10-12T00:59:50.000Z", 10_000],
    ["one millisecond before a boundary", "2026-10-12T00:59:59.999Z", 1],
    ["exactly on a boundary waits for the following minute", "2026-10-12T01:00:00.000Z", 60_000],
    ["exactly on a minute inside the hour", "2026-10-12T00:59:00.000Z", 60_000],
    ["mid-minute with sub-second precision", "2026-10-12T00:59:30.500Z", 29_500],
    ["across the midnight rollover", "2026-10-12T23:59:59.000Z", 1_000],
    ["from the start of a UTC day", "2026-10-12T00:00:00.000Z", 60_000],
  ]

  for (const [name, iso, expectedDelayMs] of cases) {
    test(name, () => {
      const nowMs = Date.parse(iso)
      const delayMs = msUntilNextUtcMinuteBoundary(nowMs)

      expect(delayMs).toBe(expectedDelayMs)
      expect((nowMs + delayMs) % 60_000).toBe(0)
      expect(nowMs + delayMs).toBeGreaterThan(nowMs)
    })
  }
})
