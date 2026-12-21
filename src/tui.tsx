/** @jsxImportSource @opentui/solid */
// The wiring between the host and the tested seam. Everything that decides what
// the line says lives in `peak-line.ts`; this module only moves a catalog body, a
// moment and a cache age in and out of it.
//
// The jsx pragma above must stay on one line: given a multi-line leading block
// comment, Bun reads the import source as "@opentui/solid\n/jsx-dev-runtime"
// and the module fails to load before setup ever runs.
import { Show, onCleanup, onMount, createEffect, createMemo, createSignal } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"

import {
  SCHEDULE_URL,
  type LineTone,
  type ScheduleView,
} from "./peak-line.js"
import { FETCH_TIMEOUT_MS, shouldFetchSchedule } from "./refresh-policy.js"
import {
  effectiveDisplayedNowMs,
  refreshSchedule,
  scheduleView,
  type ScheduleCache,
} from "./refresh-schedule.js"
import { assertSupportedHost, SUPPORTED_OPENCODE_RANGE } from "./version-guard.js"

export { SCHEDULE_URL, SUPPORTED_OPENCODE_RANGE }

/**
 * The only place a render slot is named. Moving the line to another slot is a
 * change to this token alone.
 */
export const SIDEBAR_SLOT = "sidebar.content"

/** Fallback slot used when the sidebar slot does not mount (narrow terminals). */
export const STATUS_SLOT = "prompt.footer.status"

/** Durable storage key holding the last verified catalog body. */
export const SCHEDULE_CACHE_KEY = "deepseek-peak-schedule-v2"

/** How often the line is re-evaluated. */
export const TICK_INTERVAL_MS = 30_000

/**
 * The durable cache entry is spelled `body: null` with `fetchedAtMs: 0` when
 * absent; the store's value type cannot be `null`, because the host constrains
 * it to an object.
 */
const NO_ENTRY: ScheduleCache = { body: null, fetchedAtMs: 0 }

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
 * One line in the slot. It renders the shared schedule view, so the tick and a
 * completed fetch both repaint it without touching the seam.
 *
 * Only the state word carries the urgency colour; the prefix and the duration
 * stay muted so the eye lands on the state and not on the decoration.
 */
function PeakLine(props: { context: Plugin.Context; view: () => ScheduleView }) {
  return (
    <box flexDirection="row">
      <text fg={props.context.theme.text.muted}>{props.view().prefix}</text>
      <text fg={toneColour(props.context, props.view().tone)}>{props.view().state}</text>
      <text fg={props.context.theme.text.muted}>{props.view().suffix}</text>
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
  view: () => ScheduleView
  onMounted: () => void
  onUnmounted: () => void
}) {
  onMount(() => props.onMounted())
  onCleanup(() => props.onUnmounted())
  return <PeakLine context={props.context} view={props.view} />
}

/**
 * Compact marker for the fallback slot, used when the sidebar does not mount.
 * It renders the same tone from the shared schedule view as the sidebar line,
 * so resizing the terminal never changes the answer.
 */
function StatusPeak(props: { context: Plugin.Context; view: () => ScheduleView }) {
  return <text fg={toneColour(props.context, props.view().tone)}>●</text>
}

const mod: Plugin.Definition = {
  id: "deepseek-peak.tui",

  setup(context) {
    assertSupportedHost(context.app.version)

    const [cache, updateCache] = context.storage.store<ScheduleCache>(SCHEDULE_CACHE_KEY, {
      initial: NO_ENTRY,
    })

    // The tick belongs to setup, not to the component, so it cannot outlive the
    // plugin however the slot is mounted, unmounted or re-rendered.
    const [now, setNow] = createSignal(new Date())
    // One view shared by the sidebar line and the footer dot. Only rendering
    // differs between the two displays.
    const view = createMemo(() => {
      const moment = now()
      return scheduleView({
        body: cache.body,
        fetchedAtMs: cache.fetchedAtMs,
        nowMs: effectiveDisplayedNowMs({
          tickedNowMs: moment.getTime(),
          fetchedAtMs: cache.fetchedAtMs,
          wallNowMs: Date.now(),
        }),
      })
    })

    let inFlight = false
    let lastFailedAtMs: number | null = null
    const lifetime = new AbortController()

    function maybeRefresh(nowMs: number): void {
      if (lifetime.signal.aborted) return
      if (
        !shouldFetchSchedule({
          body: cache.body,
          fetchedAtMs: cache.fetchedAtMs,
          nowMs,
          inFlight,
          lastFailedAtMs,
        })
      ) {
        return
      }

      inFlight = true
      const request = new AbortController()
      const abortRequest = () => request.abort()
      lifetime.signal.addEventListener("abort", abortRequest, { once: true })
      const timeout = setTimeout(() => request.abort(), FETCH_TIMEOUT_MS)

      // Deliberately not awaited: setup must not block the first paint, and an
      // escaping rejection makes the host drop the plugin.
      void refreshSchedule({
        fetch,
        updateCache,
        nowMs: () => Date.now(),
        signal: request.signal,
        setDisplayedNowMs: (nowMs) => setNow(new Date(nowMs)),
      })
        .then(() => {
          lastFailedAtMs = null
        })
        .catch(() => {
          // Nothing to report and nowhere to report it to: a TUI plugin must
          // not write to the terminal. The line stays at `unknown`, which is
          // the honest answer when the rate could not be confirmed.
          lastFailedAtMs = Date.now()
        })
        .finally(() => {
          clearTimeout(timeout)
          lifetime.signal.removeEventListener("abort", abortRequest)
          inFlight = false
        })
    }

    const timer = setInterval(() => {
      const moment = new Date()
      setNow(moment)
      maybeRefresh(moment.getTime())
    }, TICK_INTERVAL_MS)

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
          view={view}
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
          <StatusPeak context={context} view={view} />
        </Show>
      ),
    })

    // A fresh entry renders on the first paint and never reaches the network.
    // A missing, expired, or future-dated entry starts one non-blocking fetch.
    maybeRefresh(now().getTime())

    return () => {
      if (mountCheck !== undefined) clearTimeout(mountCheck)
      clearInterval(timer)
      lifetime.abort()
      releaseSidebarSlot()
      releaseStatusSlot()
    }
  },
}

export default mod

