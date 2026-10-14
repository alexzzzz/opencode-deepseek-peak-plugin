/**
 * The tested seam: page body + moment + cache age in, sidebar line out.
 *
 * Everything this module needs to vary is a parameter. It never reads the host
 * clock and never reads the host timezone, so the same inputs render the same
 * line on Windows, macOS and Linux.
 */

export const UNKNOWN_LINE = "DeepSeek: unknown"

/**
 * A cache entry older than this is treated as no entry at all.
 *
 * Exported so the wiring decides to re-fetch on the same threshold the seam
 * decides to render `unknown` on. Two copies of this number would let the
 * plugin refetch on a schedule that disagrees with what it displays.
 */
export const MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1000

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS
const MINUTES_PER_DAY = 24 * 60

export interface SidebarLineInput {
  /** The fetched page body. `null` when no fetch has ever succeeded. */
  readonly body: string | null
  /** The moment the line is rendered for. Never read from the host clock. */
  readonly now: Date
  /** Age of the cached body in milliseconds. `null` when there is no entry. */
  readonly cacheAgeMs: number | null
}

interface Window {
  /** Minutes after midnight UTC. */
  readonly startMin: number
  /** Minutes after midnight UTC. */
  readonly endMin: number
}

interface Schedule {
  readonly windows: readonly Window[]
  /** UTC weekday numbers the windows apply to, 0 = Sunday. */
  readonly days: ReadonlySet<number>
}

/**
 * The peak-hours sentence, not the pricing table. The table carries the same
 * rates once per plan tab, so parsing it yields duplicates.
 */
const PEAK_HOURS_SENTENCE =
  /peak hours are (\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s+and\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s+UTC,\s*([A-Za-z]+)\s+(?:through|to|-)\s*([A-Za-z]+)/i

const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
]

export function renderSidebarLine(input: SidebarLineInput): string {
  if (input.body === null) return UNKNOWN_LINE
  if (input.cacheAgeMs === null || input.cacheAgeMs > MAX_CACHE_AGE_MS) return UNKNOWN_LINE

  const schedule = parseSchedule(input.body)
  if (schedule === null) return UNKNOWN_LINE

  const nowMs = input.now.getTime()
  const dayStartMs = startOfUtcDay(input.now)
  const weekday = input.now.getUTCDay()

  const open = openWindow(schedule, nowMs, weekday, dayStartMs)
  if (open !== null) {
    const endMs = dayStartMs + open.endMin * MINUTE_MS
    return `DeepSeek: peak (${formatDuration(endMs - nowMs)})`
  }

  const next = nextWindow(schedule, nowMs, weekday, dayStartMs)
  if (next === null) return UNKNOWN_LINE
  const nextEndMs = next.startMs + (next.window.endMin - next.window.startMin) * MINUTE_MS
  return `DeepSeek: off-peak (${formatDuration(nextEndMs - nowMs)})`
}

function parseSchedule(html: string): Schedule | null {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")

  const match = PEAK_HOURS_SENTENCE.exec(text)
  if (match === null) return null

  const numbers = match.slice(1, 9).map(Number)
  const from = WEEKDAY_NAMES.indexOf(match[9]!.toLowerCase())
  const to = WEEKDAY_NAMES.indexOf(match[10]!.toLowerCase())
  if (from < 0 || to < 0) return null

  const windows: Window[] = [
    { startMin: numbers[0]! * 60 + numbers[1]!, endMin: numbers[2]! * 60 + numbers[3]! },
    { startMin: numbers[4]! * 60 + numbers[5]!, endMin: numbers[6]! * 60 + numbers[7]! },
  ]
  if (windows.some((w) => w.startMin < 0 || w.endMin > MINUTES_PER_DAY || w.startMin >= w.endMin)) {
    return null
  }

  return { windows, days: weekdayRange(from, to) }
}

/** The days from `from` to `to` inclusive, wrapping at the end of the week. */
function weekdayRange(from: number, to: number): ReadonlySet<number> {
  // A single-day qualifier (one weekday named only) is a degenerate range
  // covering exactly that day. The `through`/`to`/`-` list form does not
  // appear that way in the published page, but a same-day rule must not expand
  // to the whole week.
  if (from === to) return new Set([from])
  const days = new Set<number>()
  let day = from
  do {
    days.add(day)
    day = (day + 1) % 7
  } while (day !== to)
  days.add(to)
  return days
}

function startOfUtcDay(now: Date): number {
  const elapsed =
    now.getUTCHours() * 60 * MINUTE_MS +
    now.getUTCMinutes() * MINUTE_MS +
    now.getUTCSeconds() * 1000 +
    now.getUTCMilliseconds()
  return now.getTime() - elapsed
}

/** The window the moment falls inside, or `null` when the moment is off-peak. */
function openWindow(
  schedule: Schedule,
  nowMs: number,
  weekday: number,
  dayStartMs: number,
): Window | null {
  if (!schedule.days.has(weekday)) return null
  for (const window of schedule.windows) {
    const startMs = dayStartMs + window.startMin * MINUTE_MS
    const endMs = dayStartMs + window.endMin * MINUTE_MS
    if (nowMs >= startMs && nowMs < endMs) return window
  }
  return null
}

interface NextWindow {
  readonly window: Window
  readonly startMs: number
}

/**
 * The first window that has not opened yet, searching forward through the
 * weekday rule. Searching seven days ahead is enough because the rule repeats.
 */
function nextWindow(
  schedule: Schedule,
  nowMs: number,
  weekday: number,
  dayStartMs: number,
): NextWindow | null {
  for (let offset = 0; offset <= 7; offset++) {
    if (!schedule.days.has((weekday + offset) % 7)) continue
    const thatDay = dayStartMs + offset * DAY_MS
    for (const window of schedule.windows) {
      const startMs = thatDay + window.startMin * MINUTE_MS
      if (startMs > nowMs) return { window, startMs }
    }
  }
  return null
}

/** Whole minutes, rounded up, never below one. */
function formatDuration(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / MINUTE_MS))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`
}

/**
 * Urgency of a rendered line, so the caller can colour it without parsing
 * anything itself.
 */
export type LineTone = "urgent" | "warning" | "calm" | "unknown"

/** Below this many minutes left, the window is about to flip. */
export const URGENT_MINUTES = 5

/** Below this many minutes left, the flip is close enough to act on. */
export const WARNING_MINUTES = 15

/** `DeepSeek: peak (1h 44m)` and `DeepSeek: off-peak (44m)`. */
const RENDERED_LINE = /^DeepSeek: (peak|off-peak) \((?:(\d+)h )?(\d+)m\)$/

/**
 * The tone of a rendered line.
 *
 * `peak` is always urgent: the expensive window is open right now. An
 * off-peak line escalates as its remaining time runs out. `unknown` stays
 * unknown; it is not a rate and must not be coloured like one.
 */
export function toneOfLine(line: string): LineTone {
  const match = RENDERED_LINE.exec(line)
  if (match === null) return "unknown"

  const minutes = Number(match[2] ?? 0) * 60 + Number(match[3])
  if (match[1] === "peak") return "urgent"
  if (minutes < URGENT_MINUTES) return "urgent"
  if (minutes < WARNING_MINUTES) return "warning"
  return "calm"
}