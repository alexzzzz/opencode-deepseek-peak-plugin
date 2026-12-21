import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { SCHEDULE_URL } from "../src/peak-line"
import {
  effectiveDisplayedNowMs,
  refreshSchedule,
  scheduleView,
  type ScheduleCache,
  type ScheduleRefreshInput,
} from "../src/refresh-schedule"

/** Public Go model catalog fixture carrying DeepSeek's price multipliers. */
const MODELS = readFileSync(fileURLToPath(new URL("./fixtures/go-models.json", import.meta.url)), "utf8")

/** Monday 12 October 2026, 02:16 UTC: inside DeepSeek's first peak window. */
const PEAK_MOMENT_MS = Date.parse("2026-10-12T02:16:00Z")

function catalogResponse(status: number, body: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  }
}

function inheritedWeekdayBody(weekday: string): string {
  const body = JSON.parse(MODELS)
  body.data[0].cost.text.multipliers[0].when.utc_days.in = [weekday]
  return JSON.stringify(body)
}

function failingRefresh(
  fetch: ScheduleRefreshInput["fetch"],
  signal: AbortSignal = new AbortController().signal,
) {
  const cache: ScheduleCache = { body: "previous catalog", fetchedAtMs: 1 }
  let writes = 0
  let displayedNowMs = 0

  return {
    refresh: () =>
      refreshSchedule({
        fetch,
        updateCache: async (mutate) => {
          writes += 1
          mutate(cache)
        },
        nowMs: () => PEAK_MOMENT_MS,
        signal,
        setDisplayedNowMs: (ms) => {
          displayedNowMs = ms
        },
      }),
    expectUntouched: () => {
      expect(writes).toBe(0)
      expect(displayedNowMs).toBe(0)
      expect(cache).toEqual({ body: "previous catalog", fetchedAtMs: 1 })
    },
  }
}

test("a valid 2xx catalog writes the body and a fresh fetch timestamp", async () => {
  const cache: ScheduleCache = { body: null, fetchedAtMs: 0 }
  const writes: ScheduleCache[] = []
  const requests: Array<{ url: string; signal: AbortSignal }> = []
  const signal = new AbortController().signal

  await refreshSchedule({
    fetch: async (url, init) => {
      requests.push({ url, signal: init.signal })
      return catalogResponse(200, MODELS)
    },
    updateCache: async (mutate) => {
      mutate(cache)
      writes.push({ ...cache })
    },
    nowMs: () => PEAK_MOMENT_MS,
    signal,
    setDisplayedNowMs: () => {},
  })

  expect(requests).toEqual([{ url: SCHEDULE_URL, signal }])
  expect(writes).toEqual([{ body: MODELS, fetchedAtMs: PEAK_MOMENT_MS }])
  expect(cache).toEqual({ body: MODELS, fetchedAtMs: PEAK_MOMENT_MS })
})

test("a non-OK HTTP response throws and writes nothing", async () => {
  const { refresh, expectUntouched } = failingRefresh(async () => catalogResponse(503, MODELS))

  await expect(refresh()).rejects.toThrow(`opencode-deepseek-peak-plugin: ${SCHEDULE_URL} responded 503.`)
  expectUntouched()
})

test("a 2xx body without a parseable DeepSeek schedule throws and writes nothing", async () => {
  const bodies = ['{"data":[]}', "not json at all", "<html><body>maintenance</body></html>"]

  for (const body of bodies) {
    const { refresh, expectUntouched } = failingRefresh(async () => catalogResponse(200, body))

    await expect(refresh()).rejects.toThrow(
      "opencode-deepseek-peak-plugin: catalog no longer carries a parseable DeepSeek peak multiplier.",
    )
    expectUntouched()
  }
})

test("a 2xx body with an inherited weekday name throws and leaves cache and displayed moment untouched", async () => {
  for (const weekday of ["constructor", "__proto__"]) {
    const { refresh, expectUntouched } = failingRefresh(async () => catalogResponse(200, inheritedWeekdayBody(weekday)))

    await expect(refresh()).rejects.toThrow(
      "opencode-deepseek-peak-plugin: catalog no longer carries a parseable DeepSeek peak multiplier.",
    )
    expectUntouched()
  }
})

test("an aborted request throws and writes nothing", async () => {
  const controller = new AbortController()
  let finishBody: (body: string) => void = () => {}
  const bodyRead = new Promise<string>((resolve) => {
    finishBody = resolve
  })
  const { refresh, expectUntouched } = failingRefresh(
    async () => ({ ok: true, status: 200, text: () => bodyRead }),
    controller.signal,
  )

  const pending = refresh()
  controller.abort()
  finishBody(MODELS)

  await expect(pending).rejects.toThrow("opencode-deepseek-peak-plugin: schedule refresh was aborted.")
  expectUntouched()
})

test("a successful refresh advances the displayed moment so the shared view leaves unknown immediately", async () => {
  const cache: ScheduleCache = { body: null, fetchedAtMs: 0 }
  let displayedNowMs = PEAK_MOMENT_MS - 60_000
  const before = scheduleView({ body: cache.body, fetchedAtMs: cache.fetchedAtMs, nowMs: displayedNowMs })
  expect(before.line).toBe("DeepSeek: unknown")

  await refreshSchedule({
    fetch: async () => catalogResponse(200, MODELS),
    updateCache: async (mutate) => {
      mutate(cache)
    },
    nowMs: () => PEAK_MOMENT_MS,
    signal: new AbortController().signal,
    setDisplayedNowMs: (ms) => {
      displayedNowMs = ms
    },
  })

  expect(displayedNowMs).toBeGreaterThanOrEqual(cache.fetchedAtMs)
  const after = scheduleView({ body: cache.body, fetchedAtMs: cache.fetchedAtMs, nowMs: displayedNowMs })
  expect(after.line).toBe("DeepSeek: peak (1h 44m)")
  expect(after.state).toBe("peak")
  expect(after.tone).toBe("peak")
})

test("a genuinely future-dated cache is capped at the wall clock below its fetch timestamp and still renders unknown", () => {
  const fetchedAtMs = PEAK_MOMENT_MS
  const wallNowMs = fetchedAtMs - 10_000
  const tickedNowMs = wallNowMs - 30_000

  const effectiveNowMs = effectiveDisplayedNowMs({ tickedNowMs, fetchedAtMs, wallNowMs })
  expect(effectiveNowMs).toBe(wallNowMs)

  const view = scheduleView({ body: MODELS, fetchedAtMs, nowMs: effectiveNowMs })
  expect(view.line).toBe("DeepSeek: unknown")
  expect(view.state).toBe("unknown")
  expect(view.suffix).toBe("")
  expect(view.tone).toBe("unknown")
})

test("a normal ticked moment after the fetch timestamp stays unchanged and keeps the off-peak countdown and calm tone", () => {
  const tickedNowMs = Date.parse("2026-10-12T10:00:00Z")
  const fetchedAtMs = tickedNowMs - 20_000
  const wallNowMs = tickedNowMs + 5_000

  const effectiveNowMs = effectiveDisplayedNowMs({ tickedNowMs, fetchedAtMs, wallNowMs })
  expect(effectiveNowMs).toBe(tickedNowMs)

  const view = scheduleView({ body: MODELS, fetchedAtMs, nowMs: effectiveNowMs })
  expect(view.line).toBe("DeepSeek: off-peak (15h 00m)")
  expect(view.state).toBe("off-peak")
  expect(view.suffix).toBe(" (15h 00m)")
  expect(view.tone).toBe("calm")
})

test("another instance's stale tick catches up to a fresh fetch and renders the peak line with countdown and tone", () => {
  const fetchedAtMs = PEAK_MOMENT_MS
  const tickedNowMs = fetchedAtMs - 20_000
  const wallNowMs = fetchedAtMs

  const before = scheduleView({
    body: MODELS,
    fetchedAtMs,
    nowMs: tickedNowMs,
  })
  expect(before.line).toBe("DeepSeek: unknown")

  const effectiveNowMs = effectiveDisplayedNowMs({ tickedNowMs, fetchedAtMs, wallNowMs })
  expect(effectiveNowMs).toBe(fetchedAtMs)

  const after = scheduleView({ body: MODELS, fetchedAtMs, nowMs: effectiveNowMs })
  expect(after.line).toBe("DeepSeek: peak (1h 44m)")
  expect(after.state).toBe("peak")
  expect(after.suffix).toBe(" (1h 44m)")
  expect(after.tone).toBe("peak")
})
