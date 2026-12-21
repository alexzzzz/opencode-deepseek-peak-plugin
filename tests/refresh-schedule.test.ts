import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { SCHEDULE_URL } from "../src/peak-line"
import { refreshSchedule, scheduleView, type ScheduleCache } from "../src/refresh-schedule"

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
  const cache: ScheduleCache = { body: "previous catalog", fetchedAtMs: 1 }
  let writes = 0
  let displayedNowMs = 0

  await expect(
    refreshSchedule({
      fetch: async () => catalogResponse(503, MODELS),
      updateCache: async (mutate) => {
        writes += 1
        mutate(cache)
      },
      nowMs: () => PEAK_MOMENT_MS,
      signal: new AbortController().signal,
      setDisplayedNowMs: (ms) => {
        displayedNowMs = ms
      },
    }),
  ).rejects.toThrow(`opencode-deepseek-peak-plugin: ${SCHEDULE_URL} responded 503.`)

  expect(writes).toBe(0)
  expect(displayedNowMs).toBe(0)
  expect(cache).toEqual({ body: "previous catalog", fetchedAtMs: 1 })
})

test("a 2xx body without a parseable DeepSeek schedule throws and writes nothing", async () => {
  const bodies = ['{"data":[]}', "not json at all", "<html><body>maintenance</body></html>"]

  for (const body of bodies) {
    const cache: ScheduleCache = { body: "previous catalog", fetchedAtMs: 1 }
    let writes = 0
    let displayedNowMs = 0

    await expect(
      refreshSchedule({
        fetch: async () => catalogResponse(200, body),
        updateCache: async (mutate) => {
          writes += 1
          mutate(cache)
        },
        nowMs: () => PEAK_MOMENT_MS,
        signal: new AbortController().signal,
        setDisplayedNowMs: (ms) => {
          displayedNowMs = ms
        },
      }),
    ).rejects.toThrow(
      "opencode-deepseek-peak-plugin: catalog no longer carries a parseable DeepSeek peak multiplier.",
    )

    expect(writes).toBe(0)
    expect(displayedNowMs).toBe(0)
    expect(cache).toEqual({ body: "previous catalog", fetchedAtMs: 1 })
  }
})

test("an aborted request throws and writes nothing", async () => {
  const controller = new AbortController()
  let finishBody: (body: string) => void = () => {}
  const bodyRead = new Promise<string>((resolve) => {
    finishBody = resolve
  })
  const cache: ScheduleCache = { body: "previous catalog", fetchedAtMs: 1 }
  let writes = 0
  let displayedNowMs = 0

  const refresh = refreshSchedule({
    fetch: async () => ({ ok: true, status: 200, text: () => bodyRead }),
    updateCache: async (mutate) => {
      writes += 1
      mutate(cache)
    },
    nowMs: () => PEAK_MOMENT_MS,
    signal: controller.signal,
    setDisplayedNowMs: (ms) => {
      displayedNowMs = ms
    },
  })

  controller.abort()
  finishBody(MODELS)

  await expect(refresh).rejects.toThrow("opencode-deepseek-peak-plugin: schedule refresh was aborted.")
  expect(writes).toBe(0)
  expect(displayedNowMs).toBe(0)
  expect(cache).toEqual({ body: "previous catalog", fetchedAtMs: 1 })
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
