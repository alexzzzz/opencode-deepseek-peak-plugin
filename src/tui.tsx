/** @jsxImportSource @opentui/solid */
// The wiring between the host and the tested seam. Everything that decides what
// the line says lives in `peak-line.ts`; this module only moves a page body, a
// moment and a cache age in and out of it.
//
// The jsx pragma above must stay on one line: given a multi-line leading block
// comment, Bun reads the import source as "@opentui/solid\n/jsx-dev-runtime"
// and the module fails to load before setup ever runs.
import { Show, onCleanup, onMount, createEffect, createMemo, createSignal } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"

import { evaluateSchedule, MAX_CACHE_AGE_MS, renderSidebarLine, UNKNOWN_LINE, type LineTone } from "./peak-line.js"

/**
 * The only place a render slot is named. Moving the line to another slot is a
 * change to this token alone.
 */
export const SIDEBAR_SLOT = "sidebar.content"

/** Fallback slot used when the sidebar slot does not mount (narrow terminals). */
export const STATUS_SLOT = "prompt.footer.status"

/**
 * The opencode versions this plugin supports.
 *
 * The V2 host reads no plugin `engines` field, so the range is enforced in
 * setup against `context.app.version`. The surfaces used here — `ui.slot`,
 * `storage.store`, `app.version` — are V2 API, so the range is the whole 2.x
 * line. The upper bound is what lets the guard fail at all; without it the
 * guard could never report an incompatible host.
 */
export const SUPPORTED_OPENCODE_RANGE = ">=2.0.0 <3.0.0"

/** The page that defines the rates the subscriber is billed against. */
export const SCHEDULE_URL = "https://opencode.ai/v2/docs/console/go/"

/** Durable storage key holding the last verified page body. */
export const SCHEDULE_CACHE_KEY = "deepseek-peak-schedule"

/** How often the line is re-evaluated. */
export const TICK_INTERVAL_MS = 30_000

/**
 * The durable cache entry.
 *
 * The fields are mutable because `storage.store` hands the writer a draft it
 * expects to be assigned to. A missing entry is spelled `body: null` with
 * `fetchedAtMs: 0`; the store's value type cannot be `null`, because the host
 * constrains it to an object.
 */
interface ScheduleCache {
  /** The fetched page body, or null when no fetch has ever succeeded. */
  body: string | null
  /** Epoch milliseconds of the fetch that produced `body`; 0 when there is none. */
  fetchedAtMs: number
}

const NO_ENTRY: ScheduleCache = { body: null, fetchedAtMs: 0 }

type Version = readonly [major: number, minor: number, patch: number]

/** `2.0.28`, tolerating any prerelease or build suffix. */
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)/

/** One term of a range: `>=`, `<=`, `<`, `>`, `=` or a bare exact version. */
const COMPARATOR_PATTERN = /^(>=|<=|>|<|=)?(\d+)\.(\d+)\.(\d+)$/

function compare(a: Version, b: Version): number {
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index]! - b[index]!
  }
  return 0
}

const COMPARISONS: Record<string, (a: Version, b: Version) => boolean> = {
  "": (a, b) => compare(a, b) === 0,
  ">": (a, b) => compare(a, b) > 0,
  ">=": (a, b) => compare(a, b) >= 0,
  "<": (a, b) => compare(a, b) < 0,
  "<=": (a, b) => compare(a, b) <= 0,
  "=": (a, b) => compare(a, b) === 0,
}

function parseRange(range: string): readonly ((version: Version) => boolean)[] {
  return range
    .split(/\s+/)
    .filter((term) => term.length > 0)
    .map((term) => {
      const match = COMPARATOR_PATTERN.exec(term)
      if (match === null) {
        throw new Error(
          `opencode-deepseek-peak-plugin: "${term}" in ${SUPPORTED_OPENCODE_RANGE} is not a version range term.`,
        )
      }
      const target: Version = [Number(match[2]), Number(match[3]), Number(match[4])]
      const compareToTarget = COMPARISONS[match[1] ?? ""]
      if (compareToTarget === undefined) {
        throw new Error(`opencode-deepseek-peak-plugin: unsupported operator "${match[1]}" in ${SUPPORTED_OPENCODE_RANGE}.`)
      }
      return (version: Version) => compareToTarget(version, target)
    })
}

/**
 * Refuses to load on a host this plugin has not been reasoned about.
 *
 * A silent plugin is the failure mode the spec calls out: a user would see no
 * line and have no way to tell a broken plugin from a hidden sidebar.
 */
function assertSupportedHost(version: string): void {
  const match = VERSION_PATTERN.exec(version.trim())
  if (match === null) {
    throw new Error(
      `opencode-deepseek-peak-plugin: cannot read an opencode version from "${version}", so ` +
        `support for ${SUPPORTED_OPENCODE_RANGE} is unverified. Refusing to render a rate.`,
    )
  }

  const current: Version = [Number(match[1]), Number(match[2]), Number(match[3])]
  const supported = parseRange(SUPPORTED_OPENCODE_RANGE).every((test) => test(current))
  if (!supported) {
    throw new Error(
      `opencode-deepseek-peak-plugin: opencode ${version} is outside the supported range ` +
        `${SUPPORTED_OPENCODE_RANGE}. Refusing to render a rate on an unverified host.`,
    )
  }
}

/**
 * Age of the cache entry in milliseconds, or `null` when there is no entry.
 *
 * `null` covers both absent cases the seam distinguishes, as the seam
 * documents: nothing was ever fetched, and nothing is held to age.
 */
function cacheAgeMs(cache: ScheduleCache, nowMs: number): number | null {
  if (cache.body === null || cache.fetchedAtMs <= 0) return null
  return Math.max(0, nowMs - cache.fetchedAtMs)
}

/** Whether the schedule must be fetched before the line can say anything. */
function needsFetch(cache: ScheduleCache, nowMs: number): boolean {
  const age = cacheAgeMs(cache, nowMs)
  return age === null || age > MAX_CACHE_AGE_MS
}

/**
 * Fetch the page and publish it. Never throws: a failure leaves the cache
 * absent, which the seam renders as `unknown`.
 */
async function refreshSchedule(
  updateCache: (mutation: (draft: ScheduleCache) => void) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(SCHEDULE_URL, { signal })
  if (!response.ok) {
    throw new Error(`opencode-deepseek-peak-plugin: ${SCHEDULE_URL} responded ${response.status}.`)
  }
  const body = await response.text()

  // Only cache when the body actually carries a parseable schedule. A 2xx
  // page that no longer matches the sentence is not a *verified* schedule
  // (the spec: durable storage holds the last verified schedule). Caching it
  // would mark an unverified body fresh for 24 h and show `unknown` all day.
  if (renderSidebarLine({ body, now: new Date(), cacheAgeMs: 0 }) === UNKNOWN_LINE) {
    throw new Error("opencode-deepseek-peak-plugin: page no longer carries a parseable peak-hours sentence.")
  }

  await updateCache((draft) => {
    draft.body = body
    draft.fetchedAtMs = Date.now()
  })
}

/**
 * One line in the slot. It reads the moment and the cache reactively, so the
 /**
 * Theme colour for a tone, so the line follows the reader's theme instead of
 * carrying its own palette.
 */
/**
 * Pink for the peak word. The theme carries no pink semantic token, so this is
 * an explicit constant; every other tone comes from the theme so it follows the
 * reader's palette.
 */
const PEAK_COLOUR = "#f76ecb"

function toneColour(context: Plugin.Context, tone: LineTone) {
  const feedback = context.theme.text.feedback
  switch (tone) {
    case "peak":
      return PEAK_COLOUR
    case "urgent":
      return feedback.error?.base ?? context.theme.text.base
    case "warning":
      return feedback.warning?.base ?? context.theme.text.base
    case "calm":
      return feedback.success?.base ?? context.theme.text.base
    case "unknown":
      return context.theme.text.muted
  }
}

/**
 * One line in the slot. It reads the moment and the cache reactively, so the
 * tick and a completed fetch both repaint it without touching the seam.
 *
 * Only the state word carries the urgency colour; the prefix and the duration
 * stay muted so the eye lands on the state and not on the decoration.
 */
function PeakLine(props: { context: Plugin.Context; cache: ScheduleCache; now: () => Date }) {
  const view = createMemo(() => {
    const now = props.now()
    return evaluateSchedule({
      body: props.cache.body,
      now,
      cacheAgeMs: cacheAgeMs(props.cache, now.getTime()),
    })
  })

  return (
    <box flexDirection="row">
      <text fg={props.context.theme.text.muted}>{view().prefix}</text>
      <text fg={toneColour(props.context, view().tone)}>{view().state}</text>
      <text fg={props.context.theme.text.muted}>{view().suffix}</text>
    </box>
  )
}

/**
 * Wraps `PeakLine` with mount/unmount callbacks so the caller can learn
 * whether the sidebar slot is actually mounted (it is not, on narrow
 * terminals in the host's automatic sidebar mode).
 */
function SidebarPeak(props: {
  context: Plugin.Context
  cache: ScheduleCache
  now: () => Date
  onMounted: () => void
  onUnmounted: () => void
}) {
  onMount(() => props.onMounted())
  onCleanup(() => props.onUnmounted())
  return <PeakLine context={props.context} cache={props.cache} now={props.now} />
}

/**
 * Compact marker for the fallback slot, used when the sidebar does not mount.
 * Coloured by the same tone as the sidebar line: red while a peak window is
 * open or nearly over, yellow close to the flip, green while off-peak runs
 * long, muted while the rate is unknown.
 */
function StatusPeak(props: { context: Plugin.Context; cache: ScheduleCache; now: () => Date }) {
  const view = createMemo(() => {
    const now = props.now()
    return evaluateSchedule({
      body: props.cache.body,
      now,
      cacheAgeMs: cacheAgeMs(props.cache, now.getTime()),
    })
  })

  return (
    <text fg={toneColour(props.context, view().tone)}>●</text>
  )
}

const mod: Plugin.Definition = {
  id: "alexzzzz.deepseek-peak.tui",

  setup(context) {
    assertSupportedHost(context.app.version)

    const [cache, updateCache] = context.storage.store<ScheduleCache>(SCHEDULE_CACHE_KEY, {
      initial: NO_ENTRY,
    })

    // The tick belongs to setup, not to the component, so it cannot outlive the
    // plugin however the slot is mounted, unmounted or re-rendered.
    const [now, setNow] = createSignal(new Date())
    const timer = setInterval(() => setNow(new Date()), TICK_INTERVAL_MS)

    const [sidebarMounted, setSidebarMounted] = createSignal<boolean | null>(null)

    // A terminal may never raise the sidebar (for example, a narrow terminal
    // in the host's automatic sidebar mode). Detect that so the fallback slot
    // can carry the same answer instead of leaving the user blind.
    let mountCheck: ReturnType<typeof setTimeout> | undefined
    mountCheck = setTimeout(() => {
      if (sidebarMounted() === null) setSidebarMounted(false)
    }, 150)

    const releaseSidebarSlot = context.ui.slot({
      append: SIDEBAR_SLOT,
      render: () => (
        <SidebarPeak
          context={context}
          cache={cache}
          now={now}
          onMounted={() => {
            if (mountCheck !== undefined) clearTimeout(mountCheck)
            mountCheck = undefined
            setSidebarMounted(true)
          }}
          onUnmounted={() => setSidebarMounted(false)}
        />
      ),
    })

    const releaseStatusSlot = context.ui.slot({
      append: STATUS_SLOT,
      render: () => (
        <Show when={sidebarMounted() === false}>
          <StatusPeak context={context} cache={cache} now={now} />
        </Show>
      ),
    })

    const inflight = new AbortController()

    // A fresh entry renders on the first paint and never reaches the network.
    if (needsFetch(cache, now().getTime())) {
      // Deliberately not awaited: setup must not block the first paint, and an
      // escaping rejection makes the host drop the plugin.
      void refreshSchedule(updateCache, inflight.signal).catch(() => {
        // Nothing to report and nowhere to report it to: a TUI plugin must not
        // write to the terminal. The line stays at `unknown`, which is the
        // honest answer when the rate could not be confirmed.
      })
    }

    return () => {
      if (mountCheck !== undefined) clearTimeout(mountCheck)
      clearInterval(timer)
      inflight.abort()
      releaseSidebarSlot()
      releaseStatusSlot()
    }
  },
}

export default mod

