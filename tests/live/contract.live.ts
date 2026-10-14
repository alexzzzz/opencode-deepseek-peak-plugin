/**
 * Live contract input. Excluded from `bun test` on purpose: the filename has no
 * `.test`/`.spec` marker, so Bun's default discovery never sees this file and a
 * third-party outage cannot fail a local build.
 *
 * Run it explicitly:
 *
 *     bun test ./tests/live/contract.live.ts
 *     bun run test:live
 *
 * What it checks: the real page still yields a parseable sentence and still
 * yields two peak windows. It asserts shape, not the exact hours, so a
 * legitimate change to the schedule does not need a code change to be noticed.
 */

import { expect, test } from "bun:test"

import { renderSidebarLine } from "../../src/peak-line"

const SOURCE_URL = "https://opencode.ai/v2/docs/console/go/"

/** Monday, scanned at one-minute resolution for the whole UTC day. */
const PROBE_DAY = "2026-10-12"

function linesForOneUtcDay(body: string): string[] {
  const start = Date.parse(`${PROBE_DAY}T00:00:00Z`)
  return Array.from({ length: 24 * 60 }, (_, minute) =>
    renderSidebarLine({ body, now: new Date(start + minute * 60_000), cacheAgeMs: 0 }),
  )
}

/** Indices where a run of `DeepSeek: peak ...` begins. Two windows means two. */
function peakRunStarts(lines: string[]): number[] {
  const starts: number[] = []
  for (const [index, line] of lines.entries()) {
    const previous = index === 0 ? undefined : lines[index - 1]
    if (line.startsWith("DeepSeek: peak (") && !previous?.startsWith("DeepSeek: peak (")) {
      starts.push(index)
    }
  }
  return starts
}

test("the live page still renders a state for every minute of a weekday", async () => {
  const body = await fetch(SOURCE_URL).then((response) => response.text())

  expect(linesForOneUtcDay(body).filter((line) => line === "DeepSeek: unknown")).toEqual([])
}, 60_000)

test("the live page still yields two peak windows", async () => {
  const body = await fetch(SOURCE_URL).then((response) => response.text())

  expect(peakRunStarts(linesForOneUtcDay(body))).toHaveLength(2)
}, 60_000)