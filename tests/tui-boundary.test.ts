import { afterEach, describe, expect, jest, test } from "bun:test"
import type { Plugin } from "@opencode/plugin/tui"
import type { JSX } from "solid-js"

import { SIDEBAR_SLOT, STATUS_SLOT } from "../src/slots"
import type { CatalogResponse, ScheduleCache } from "../src/refresh-schedule"
import { MODELS } from "./fixtures/catalog"

const { createSignal } = await import("solid-js")
const { testRender } = await import("@opentui/solid")
const { default: mod } = await import("../src/tui")

interface RenderedClaim {
  readonly append: string
  readonly render: (input: { readonly sessionID: string }) => JSX.Element
}

interface FetchCall {
  readonly url: string
  readonly signal: AbortSignal
}

const THEME = {
  text: {
    base: "#c0c0c0",
    muted: "#808080",
    feedback: {
      error: { base: "#ff0000" },
      warning: { base: "#ffff00" },
      success: { base: "#00ff00" },
    },
  },
}

const PEAK_TONE = "#f76ecb"
const URGENT_TONE = "#ff0000"
const WARNING_TONE = "#ffff00"
const CALM_TONE = "#00ff00"
const UNKNOWN_TONE = "#808080"

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) {
    await disposers.pop()!()
  }
  jest.useRealTimers()
})

function catalogResponse(status: number, body: string): CatalogResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  }
}

function hangingFetch(_url: string, init: { signal: AbortSignal }): Promise<CatalogResponse> {
  return new Promise<CatalogResponse>((_resolve, reject) => {
    init.signal.addEventListener(
      "abort",
      () => reject(new DOMException("aborted", "AbortError")),
      { once: true },
    )
  })
}

function toHex(fg: { toInts(): readonly number[] }): string {
  const [r, g, b] = fg.toInts()
  return `#${[r, g, b].map((value) => value!.toString(16).padStart(2, "0")).join("")}`
}

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index++) {
    await Promise.resolve()
  }
}

interface StartPluginOptions {
  readonly iso: string
  readonly cache: ScheduleCache
  readonly fetch?: (url: string, init: { signal: AbortSignal }) => Promise<CatalogResponse>
}

function startPlugin(options: StartPluginOptions) {
  jest.useFakeTimers({ now: new Date(options.iso) })

  const claims: RenderedClaim[] = []
  const fetchCalls: FetchCall[] = []
  let releaseCount = 0
  const originalFetch = globalThis.fetch

  const fetchImpl = options.fetch ?? (async () => {
    throw new Error("unexpected fetch")
  })
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const request = init as { signal: AbortSignal }
    fetchCalls.push({ url: String(url), signal: request.signal })
    return fetchImpl(String(url), request)
  }) as typeof fetch
  disposers.push(() => {
    globalThis.fetch = originalFetch
  })

  const context = {
    app: { version: "2.2.0" },
    theme: THEME,
    storage: {
      store: (_key: string, _options: { initial: ScheduleCache }) => {
        const [cache, setCache] = createSignal<ScheduleCache>({ ...options.cache })
        return [
          {
            get body() {
              return cache().body
            },
            get fetchedAtMs() {
              return cache().fetchedAtMs
            },
          },
          async (mutate: (draft: ScheduleCache) => void) => {
            setCache((draft) => {
              const next = { ...draft }
              mutate(next)
              return next
            })
          },
        ] as const
      },
    },
    ui: {
      slot: (claim: RenderedClaim) => {
        claims.push(claim)
        return () => {
          releaseCount += 1
        }
      },
    },
  }

  const cleanupRaw = mod.setup(context as unknown as Plugin.Context)
  if (typeof cleanupRaw !== "function") {
    throw new Error("plugin setup did not return a cleanup function")
  }
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    cleanupRaw()
  }
  disposers.push(cleanup)

  return {
    claims,
    fetchCalls,
    get releaseCount() {
      return releaseCount
    },
    cleanup,
  }
}

async function renderSidebar(claims: readonly RenderedClaim[]) {
  const claim = claims.find((candidate) => candidate.append === SIDEBAR_SLOT)
  if (claim === undefined) throw new Error("sidebar slot claim was not registered")
  const setup = await testRender(() => claim.render({ sessionID: "test" }), { width: 40, height: 3 })
  disposers.push(() => setup.dispose())
  await setup.renderOnce()

  const rendered = () => {
    const spans = setup.captureSpans().lines[0]!.spans
    const lineText = spans.map((span) => span.text).join("")
    const line = lineText.trimEnd()
    const match = /^DeepSeek: (peak|off-peak|unknown)/.exec(line)
    if (match === null) throw new Error(`no state word in rendered line: ${JSON.stringify(line)}`)
    const state = match[1]!
    const stateStart = lineText.indexOf(state)
    let offset = 0
    let toneSpan = spans[0]!
    for (const span of spans) {
      if (stateStart >= offset && stateStart < offset + span.text.length) {
        toneSpan = span
        break
      }
      offset += span.text.length
    }
    return {
      line,
      state,
      tone: toHex(toneSpan.fg),
    }
  }

  return {
    setup,
    rendered,
    async advance(ms: number) {
      jest.advanceTimersByTime(ms)
      await settle()
      await setup.renderOnce()
      return rendered()
    },
  }
}

async function renderStatus(claims: readonly RenderedClaim[]) {
  const claim = claims.find((candidate) => candidate.append === STATUS_SLOT)
  if (claim === undefined) throw new Error("status slot claim was not registered")
  const setup = await testRender(() => claim.render({ sessionID: "test" }), { width: 40, height: 3 })
  disposers.push(() => setup.dispose())
  await setup.renderOnce()

  const rendered = () => {
    const spans = setup.captureSpans().lines[0]?.spans ?? []
    const text = spans.map((span) => span.text).join("").trim()
    const dot = spans.find((span) => span.text.includes("●"))
    if (dot === undefined) throw new Error(`no footer dot in rendered status: ${JSON.stringify(text)}`)
    return {
      text,
      tone: toHex(dot.fg),
    }
  }

  return {
    setup,
    rendered,
    async advance(ms: number) {
      jest.advanceTimersByTime(ms)
      await settle()
      await setup.renderOnce()
      return rendered()
    },
  }
}

describe("boundary-accurate schedule line", () => {
  test("setup at 00:59:50 UTC updates state and tone at the 01:00:00 opening boundary", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: MODELS, fetchedAtMs: Date.parse("2026-10-12T00:30:00.000Z") },
    })
    const sidebar = await renderSidebar(plugin.claims)

    expect(sidebar.rendered()).toEqual({
      line: "DeepSeek: off-peak (1m)",
      state: "off-peak",
      tone: URGENT_TONE,
    })

    const justBefore = await sidebar.advance(9_999)
    expect(justBefore).toEqual({
      line: "DeepSeek: off-peak (1m)",
      state: "off-peak",
      tone: URGENT_TONE,
    })

    const atBoundary = await sidebar.advance(1)
    expect(atBoundary).toEqual({
      line: "DeepSeek: peak (3h 00m)",
      state: "peak",
      tone: PEAK_TONE,
    })

    const justAfter = await sidebar.advance(1)
    expect(justAfter).toEqual({
      line: "DeepSeek: peak (3h 00m)",
      state: "peak",
      tone: PEAK_TONE,
    })

    const oneSecondAfter = await sidebar.advance(999)
    expect(oneSecondAfter).toEqual({
      line: "DeepSeek: peak (3h 00m)",
      state: "peak",
      tone: PEAK_TONE,
    })
  })

  test("the footer dot repaints its tone at the opening boundary", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: MODELS, fetchedAtMs: Date.parse("2026-10-12T00:30:00.000Z") },
    })
    jest.advanceTimersByTime(150)
    await settle()
    const status = await renderStatus(plugin.claims)

    expect(status.rendered()).toEqual({ text: "●", tone: URGENT_TONE })
    expect(await status.advance(9_850)).toEqual({ text: "●", tone: PEAK_TONE })
  })

  test("closing a peak window at 04:00:00 UTC flips back to the off-peak state and tone on the boundary", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T03:59:50.000Z",
      cache: { body: MODELS, fetchedAtMs: Date.parse("2026-10-12T02:00:00.000Z") },
    })
    const sidebar = await renderSidebar(plugin.claims)

    expect(sidebar.rendered()).toEqual({
      line: "DeepSeek: peak (1m)",
      state: "peak",
      tone: PEAK_TONE,
    })

    const justBefore = await sidebar.advance(9_999)
    expect(justBefore.state).toBe("peak")
    expect(justBefore.tone).toBe(PEAK_TONE)

    const atBoundary = await sidebar.advance(1)
    expect(atBoundary).toEqual({
      line: "DeepSeek: off-peak (2h 00m)",
      state: "off-peak",
      tone: CALM_TONE,
    })

    const justAfter = await sidebar.advance(1)
    expect(justAfter).toEqual({
      line: "DeepSeek: off-peak (2h 00m)",
      state: "off-peak",
      tone: CALM_TONE,
    })
  })

  const aroundBoundarySetupCases = [
    {
      name: "one millisecond before the opening boundary",
      iso: "2026-10-12T00:59:59.999Z",
      initial: { line: "DeepSeek: off-peak (1m)", state: "off-peak", tone: URGENT_TONE },
      msToBoundary: 1,
      afterBoundary: { line: "DeepSeek: peak (3h 00m)", state: "peak", tone: PEAK_TONE },
    },
    {
      name: "exactly on the opening boundary",
      iso: "2026-10-12T01:00:00.000Z",
      initial: { line: "DeepSeek: peak (3h 00m)", state: "peak", tone: PEAK_TONE },
      msToBoundary: 60_000,
      afterBoundary: { line: "DeepSeek: peak (2h 59m)", state: "peak", tone: PEAK_TONE },
    },
    {
      name: "just after the opening boundary",
      iso: "2026-10-12T01:00:00.001Z",
      initial: { line: "DeepSeek: peak (3h 00m)", state: "peak", tone: PEAK_TONE },
      msToBoundary: 59_999,
      afterBoundary: { line: "DeepSeek: peak (2h 59m)", state: "peak", tone: PEAK_TONE },
    },
  ] as const

  for (const setupCase of aroundBoundarySetupCases) {
    test(`setup ${setupCase.name} renders the right state and updates at the next boundary`, async () => {
      const plugin = startPlugin({
        iso: setupCase.iso,
        cache: { body: MODELS, fetchedAtMs: Date.parse("2026-10-12T00:30:00.000Z") },
      })
      const sidebar = await renderSidebar(plugin.claims)

      expect(sidebar.rendered()).toEqual(setupCase.initial)

      const justBefore =
        setupCase.msToBoundary > 1
          ? await sidebar.advance(setupCase.msToBoundary - 1)
          : sidebar.rendered()
      expect(justBefore).toEqual(setupCase.initial)

      const atBoundary = await sidebar.advance(1)
      expect(atBoundary).toEqual(setupCase.afterBoundary)
    })
  }

  test("each following boundary reschedules the tick and advances the countdown", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: MODELS, fetchedAtMs: Date.parse("2026-10-12T00:30:00.000Z") },
    })
    const sidebar = await renderSidebar(plugin.claims)

    const firstBoundary = await sidebar.advance(10_000)
    expect(firstBoundary.line).toBe("DeepSeek: peak (3h 00m)")

    const secondBoundary = await sidebar.advance(60_000)
    expect(secondBoundary.line).toBe("DeepSeek: peak (2h 59m)")

    const thirdBoundary = await sidebar.advance(60_000)
    expect(thirdBoundary.line).toBe("DeepSeek: peak (2h 58m)")
  })
})

describe("replacement timer keeps refresh behavior", () => {
  test("a boundary tick while a fetch is in flight does not start a second fetch and a success repaints", async () => {
    let resolveFetch: (response: CatalogResponse) => void = () => {}
    const reply = new Promise<CatalogResponse>((resolve) => {
      resolveFetch = resolve
    })

    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: null, fetchedAtMs: 0 },
      fetch: async () => reply,
    })
    const sidebar = await renderSidebar(plugin.claims)

    expect(plugin.fetchCalls).toHaveLength(1)
    expect(sidebar.rendered()).toEqual({
      line: "DeepSeek: unknown",
      state: "unknown",
      tone: UNKNOWN_TONE,
    })

    const during = await sidebar.advance(10_000)
    expect(during.line).toBe("DeepSeek: unknown")
    expect(plugin.fetchCalls).toHaveLength(1)
    expect(plugin.fetchCalls[0]!.signal.aborted).toBe(false)

    resolveFetch(catalogResponse(200, MODELS))
    await settle()
    await sidebar.setup.renderOnce()
    expect(sidebar.rendered()).toEqual({
      line: "DeepSeek: peak (3h 00m)",
      state: "peak",
      tone: PEAK_TONE,
    })
  })

  test("a hanging fetch still aborts at the request timeout, the retry cooldown holds and a later boundary retries", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: null, fetchedAtMs: 0 },
      fetch: hangingFetch,
    })
    const sidebar = await renderSidebar(plugin.claims)

    expect(plugin.fetchCalls).toHaveLength(1)
    const signal = plugin.fetchCalls[0]!.signal

    await sidebar.advance(14_999)
    expect(signal.aborted).toBe(false)
    expect(plugin.fetchCalls).toHaveLength(1)

    await sidebar.advance(1)
    expect(signal.aborted).toBe(true)
    await settle()

    const nextBoundary = await sidebar.advance(55_000)
    expect(nextBoundary.state).toBe("unknown")
    expect(plugin.fetchCalls).toHaveLength(1)

    const stillCoolingDown = await sidebar.advance(240_000)
    expect(stillCoolingDown.state).toBe("unknown")
    expect(plugin.fetchCalls).toHaveLength(1)

    const afterCooldown = await sidebar.advance(60_000)
    expect(afterCooldown.state).toBe("unknown")
    expect(plugin.fetchCalls).toHaveLength(2)
    expect(plugin.fetchCalls[1]!.signal.aborted).toBe(false)
  })

  test("cleanup stops the boundary timer, aborts an in-flight request and releases both slots", async () => {
    const plugin = startPlugin({
      iso: "2026-10-12T00:59:50.000Z",
      cache: { body: null, fetchedAtMs: 0 },
      fetch: hangingFetch,
    })

    expect(plugin.claims).toHaveLength(2)
    expect(plugin.fetchCalls).toHaveLength(1)
    expect(plugin.fetchCalls[0]!.signal.aborted).toBe(false)

    plugin.cleanup()
    expect(plugin.fetchCalls[0]!.signal.aborted).toBe(true)
    expect(plugin.releaseCount).toBe(2)

    await settle()
    expect(jest.getTimerCount()).toBe(0)

    jest.advanceTimersByTime(120_000)
    await settle()
    expect(plugin.fetchCalls).toHaveLength(1)
  })
})
