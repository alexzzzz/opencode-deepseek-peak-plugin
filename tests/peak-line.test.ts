import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { evaluateSchedule, hasParseableSchedule, renderSidebarLine } from "../src/peak-line"

/** Public Go model catalog carrying DeepSeek's structured price multipliers. */
const MODELS = readFileSync(fileURLToPath(new URL("./fixtures/go-models.json", import.meta.url)), "utf8")

/** A cache entry an hour old is comfortably fresh. */
const FRESH_MS = 60 * 60 * 1000

/** Monday 12 October 2026, a weekday the catalog describes. */
const MONDAY = "2026-10-12"

function lineAt(iso: string, body: string | null = MODELS, cacheAgeMs: number | null = FRESH_MS) {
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

  test("the instant a window closes is already off-peak, counting to the next rate change", () => {
    expect(lineAt(`${MONDAY}T04:00:00Z`)).toBe("DeepSeek: off-peak (2h 00m)")
    expect(lineAt(`${MONDAY}T10:00:00Z`)).toBe("DeepSeek: off-peak (15h 00m)")
  })

  test("the gap between the two windows is off-peak, counting to the second window opening", () => {
    expect(lineAt(`${MONDAY}T05:00:00Z`)).toBe("DeepSeek: off-peak (1h 00m)")
  })

  test("before the first window of the day, off-peak counts to that window opening", () => {
    expect(lineAt(`${MONDAY}T00:30:00Z`)).toBe("DeepSeek: off-peak (30m)")
  })

  test("late in the weekday, off-peak counts across midnight to tomorrow morning", () => {
    expect(lineAt(`${MONDAY}T13:00:00Z`)).toBe("DeepSeek: off-peak (12h 00m)")
    expect(lineAt(`${MONDAY}T23:00:00Z`)).toBe("DeepSeek: off-peak (2h 00m)")
  })
})

describe("off-peak across the weekend", () => {
  // Saturday 17 and Sunday 18 October 2026. The catalog says weekends are
  // off-peak, so the countdown must skip them rather than land inside one.

  test("on a Saturday, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-17T12:00:00Z")).toBe("DeepSeek: off-peak (37h 00m)")
  })

  test("on a Sunday, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-18T09:00:00Z")).toBe("DeepSeek: off-peak (16h 00m)")
  })

  test("on a Sunday evening, off-peak counts to Monday morning", () => {
    expect(lineAt("2026-10-18T23:30:00Z")).toBe("DeepSeek: off-peak (1h 30m)")
  })

  test("on a Friday evening, off-peak skips the whole weekend and counts to Monday", () => {
    expect(lineAt("2026-10-16T23:00:00Z")).toBe("DeepSeek: off-peak (50h 00m)")
  })
})

describe("cache age", () => {
  const DAY_MS = 24 * 60 * 60 * 1000
  const INSIDE_PEAK = `${MONDAY}T02:16:00Z`

  test("a fresh entry renders the state", () => {
    expect(lineAt(INSIDE_PEAK, MODELS, 60 * 1000)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("no entry at all renders unknown", () => {
    expect(lineAt(INSIDE_PEAK, MODELS, null)).toBe("DeepSeek: unknown")
    expect(lineAt(INSIDE_PEAK, null)).toBe("DeepSeek: unknown")
  })

  test("an entry older than a day is treated as no entry and renders unknown", () => {
    expect(lineAt(INSIDE_PEAK, MODELS, DAY_MS + 1)).toBe("DeepSeek: unknown")
  })

  test("an entry exactly a day old is still fresh, because only an older one is not", () => {
    expect(lineAt(INSIDE_PEAK, MODELS, DAY_MS)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("a negative cache age is treated as absent, not clamped to zero", () => {
    expect(lineAt(INSIDE_PEAK, MODELS, -1)).toBe("DeepSeek: unknown")
    expect(lineAt(INSIDE_PEAK, MODELS, -DAY_MS)).toBe("DeepSeek: unknown")
  })
})

describe("duration formatting", () => {
  test("under an hour the hours part is omitted entirely", () => {
    expect(lineAt(`${MONDAY}T03:16:00Z`)).toBe("DeepSeek: peak (44m)")
    expect(lineAt(`${MONDAY}T03:55:00Z`)).toBe("DeepSeek: peak (5m)")
  })

  test("an exact hour shows zero-padded minutes, so it is not a rounded figure", () => {
    expect(lineAt(`${MONDAY}T02:00:00Z`)).toBe("DeepSeek: peak (2h 00m)")
    expect(lineAt(`${MONDAY}T07:00:00Z`)).toBe("DeepSeek: peak (3h 00m)")
  })

  test("a part-minute remainder rounds up", () => {
    expect(lineAt(`${MONDAY}T03:16:00.001Z`)).toBe("DeepSeek: peak (44m)")
    expect(lineAt(`${MONDAY}T01:59:59Z`)).toBe("DeepSeek: peak (2h 01m)")
  })

  test("a remainder under a minute rounds up to one, never to zero", () => {
    expect(lineAt(`${MONDAY}T03:59:59.999Z`)).toBe("DeepSeek: peak (1m)")
    expect(lineAt(`${MONDAY}T09:59:59.999Z`)).toBe("DeepSeek: peak (1m)")
  })

  test("a remainder that rounds up past an hour becomes that hour", () => {
    expect(lineAt(`${MONDAY}T03:00:30Z`)).toBe("DeepSeek: peak (1h 00m)")
  })
})

describe("invalid catalog bodies", () => {
  const INSIDE_PEAK = `${MONDAY}T02:16:00Z`

  test("malformed JSON renders unknown rather than falling back to a guess", () => {
    expect(lineAt(INSIDE_PEAK, '{"data": [')).toBe("DeepSeek: unknown")
    expect(lineAt(INSIDE_PEAK, "not json at all")).toBe("DeepSeek: unknown")
  })

  test("an HTML error page renders unknown", () => {
    const html = `<html><body><p>DeepSeek: Peak hours are 01:00-04:00 and 06:00-10:00
      UTC, Monday through Friday; all other hours are Off-Peak.</p></body></html>`
    expect(lineAt(INSIDE_PEAK, html)).toBe("DeepSeek: unknown")
  })

  test("a catalogue with an unrecognised shape renders unknown", () => {
    expect(lineAt(INSIDE_PEAK, "{}")).toBe("DeepSeek: unknown")
    expect(lineAt(INSIDE_PEAK, '{"data":[]}')).toBe("DeepSeek: unknown")
    expect(lineAt(INSIDE_PEAK, '{"data":[{"canonical_id":"deepseek/x","cost":{"text":{"multipliers":[]}}}]}')).toBe(
      "DeepSeek: unknown",
    )
    expect(lineAt(INSIDE_PEAK, "[1,2,3]")).toBe("DeepSeek: unknown")
  })
})

describe("model catalog parse", () => {
  const INSIDE_PEAK = `${MONDAY}T02:16:00Z`
  const multiplier = JSON.parse(MODELS).data[0].cost.text.multipliers[0]

  function catalogWith(value: unknown, canonicalId = "deepseek/test") {
    return JSON.stringify({
      data: [{ id: "deepseek-test", canonical_id: canonicalId, cost: { text: { multipliers: [value] } } }],
    })
  }

  test("a structured DeepSeek price multiplier renders the schedule", () => {
    expect(lineAt(INSIDE_PEAK, MODELS)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("a future DeepSeek model is found by its provider, not a hardcoded model name", () => {
    const rotated = JSON.stringify({
      data: [{ canonical_id: "deepseek/future-model", cost: { text: { multipliers: [multiplier] } } }],
    })
    expect(lineAt(INSIDE_PEAK, rotated)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("another provider is ignored even when its model ID starts with deepseek", () => {
    expect(lineAt(INSIDE_PEAK, catalogWith(multiplier, "other/deepseek-test"))).toBe("DeepSeek: unknown")
  })

  test("the documented top-level cost multipliers shape is accepted", () => {
    const body = JSON.stringify({
      data: [{ canonical_id: "deepseek/test", cost: { multipliers: [multiplier] } }],
    })
    expect(lineAt(INSIDE_PEAK, body)).toBe("DeepSeek: peak (1h 44m)")
  })

  test("a multiplier that does not raise the price is not a peak window", () => {
    expect(lineAt(INSIDE_PEAK, catalogWith({ ...multiplier, factor: 1 }))).toBe("DeepSeek: unknown")
  })

  test("different DeepSeek schedules render unknown instead of picking one model", () => {
    const changed = structuredClone(multiplier)
    changed.when.any[1].all[0].utc_hours.gte = "07:00"
    const body = JSON.stringify({
      data: [
        { canonical_id: "deepseek/a", cost: { text: { multipliers: [multiplier] } } },
        { canonical_id: "deepseek/b", cost: { text: { multipliers: [changed] } } },
      ],
    })
    expect(lineAt(INSIDE_PEAK, body)).toBe("DeepSeek: unknown")
  })

  test("an invalid UTC boundary renders unknown instead of guessing", () => {
    const invalid = structuredClone(multiplier)
    invalid.when.any[0].all[0].utc_hours.gte = "24:00"
    expect(lineAt(INSIDE_PEAK, catalogWith(invalid))).toBe("DeepSeek: unknown")
  })

  test("a weekday list naming an inherited object property renders unknown and is not parseable", () => {
    for (const name of ["constructor", "__proto__"]) {
      const inherited = structuredClone(multiplier)
      inherited.when.utc_days.in = [name]
      const body = catalogWith(inherited)
      expect(lineAt(INSIDE_PEAK, body)).toBe("DeepSeek: unknown")
      expect(hasParseableSchedule(body)).toBe(false)
    }
  })

  test("full weekday names parse to the same schedule as their abbreviations", () => {
    const full = structuredClone(multiplier)
    full.when.utc_days.in = ["monday", "tuesday", "wednesday", "thursday", "friday"]
    const fullBody = catalogWith(full)
    expect(hasParseableSchedule(fullBody)).toBe(true)
    expect(lineAt(INSIDE_PEAK, fullBody)).toBe("DeepSeek: peak (1h 44m)")
    expect(lineAt("2026-10-17T12:00:00Z", fullBody)).toBe("DeepSeek: off-peak (37h 00m)")
  })

  test("window order in the catalog does not change the answer", () => {
    const reversed = structuredClone(multiplier)
    reversed.when.any.reverse()
    expect(lineAt(INSIDE_PEAK, catalogWith(reversed))).toBe("DeepSeek: peak (1h 44m)")
  })
})

describe("line tone", () => {
  function toneAt(iso: string, body: string | null = MODELS, cacheAgeMs: number | null = FRESH_MS) {
    return evaluateSchedule({ body, now: new Date(iso), cacheAgeMs }).tone
  }

  test("a peak window has its own tone, whatever is left of it", () => {
    expect(toneAt(`${MONDAY}T02:16:00Z`)).toBe("peak")
    expect(toneAt(`${MONDAY}T03:59:00Z`)).toBe("peak")
  })

  test("an off-peak run turns yellow at fifteen minutes and red under five", () => {
    // The next window opens at 06:00 UTC, so these are the minutes left in the
    // off-peak run itself, not the figure the line shows.
    expect(toneAt(`${MONDAY}T05:20:00Z`)).toBe("calm")
    expect(toneAt(`${MONDAY}T05:44:59Z`)).toBe("calm")
    expect(toneAt(`${MONDAY}T05:45:00Z`)).toBe("warning")
    expect(toneAt(`${MONDAY}T05:46:00Z`)).toBe("warning")
    expect(toneAt(`${MONDAY}T05:51:00Z`)).toBe("warning")
    expect(toneAt(`${MONDAY}T05:55:00Z`)).toBe("warning")
    expect(toneAt(`${MONDAY}T05:55:01Z`)).toBe("urgent")
    expect(toneAt(`${MONDAY}T05:55:30Z`)).toBe("urgent")
    expect(toneAt(`${MONDAY}T05:59:30Z`)).toBe("urgent")
  })

  test("unknown is never coloured like a rate", () => {
    expect(toneAt(`${MONDAY}T02:16:00Z`, MODELS, null)).toBe("unknown")
    expect(toneAt(`${MONDAY}T02:16:00Z`, MODELS, -FRESH_MS)).toBe("unknown")
    expect(toneAt(`${MONDAY}T02:16:00Z`, "not json")).toBe("unknown")
  })

  test("the coloured part is the state word alone", () => {
    const view = evaluateSchedule({
      body: MODELS,
      now: new Date(`${MONDAY}T02:16:00Z`),
      cacheAgeMs: FRESH_MS,
    })
    expect(view.prefix + view.state + view.suffix).toBe(view.line)
    expect(view.state).toBe("peak")

    const unknown = evaluateSchedule({ body: null, now: new Date(MONDAY), cacheAgeMs: null })
    expect(unknown.prefix + unknown.state + unknown.suffix).toBe(unknown.line)
  })
})