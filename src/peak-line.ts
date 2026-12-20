/**
 * The tested seam: page body + moment + cache age in, sidebar line out.
 *
 * Everything this module needs to vary is a parameter. It never reads the host
 * clock and never reads the host timezone, so the same inputs render the same
 * line on Windows, macOS and Linux.
 */

export const UNKNOWN_LINE = "DeepSeek: unknown"

/** The public Go catalog that carries the current DeepSeek price multipliers. */
export const SCHEDULE_URL = "https://opencode.ai/inference/go/v1/models"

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
  /** The fetched schedule body. `null` when no fetch has ever succeeded. */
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
 * Former prose schedule parser. Kept so older captured page bodies still work
 * at the tested seam.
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

const WEEKDAY_NUMBERS: Readonly<Record<string, number>> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

export function renderSidebarLine(input: SidebarLineInput): string {
  return evaluateSchedule(input).line
}

/** The line split so the state word can be coloured on its own. */
export interface ScheduleView {
  /** The whole line, exactly as a reader sees it. */
  readonly line: string
  /** The state word, or `"unknown"`. */
  readonly state: "peak" | "off-peak" | "unknown"
  /** `DeepSeek: ` */
  readonly prefix: string
  /** ` (1h 44m)`, empty when the state is unknown. */
  readonly suffix: string
  /** Urgency of the state word. */
  readonly tone: LineTone
}

/**
 * The schedule at a moment: the rendered line, plus the parts the wiring
 * needs to colour the state word on its own.
 *
 * `peak` means a peak window is open right now, so the word carries the pink
 * peak tone.
 * The figure in brackets and the colour read the same quantity in both states:
 * the time left in the run that is in effect now. For `peak` that is the rest
 * of the open window; for `off-peak` it is the run up to the next peak window
 * opening, which is where the rate changes.
 */
export function evaluateSchedule(input: SidebarLineInput): ScheduleView {
  const unknown: ScheduleView = {
    line: UNKNOWN_LINE,
    state: "unknown",
    prefix: "DeepSeek: ",
    suffix: "",
    tone: "unknown",
  }

  if (input.body === null) return unknown
  if (input.cacheAgeMs === null || input.cacheAgeMs > MAX_CACHE_AGE_MS) return unknown

  const schedule = parseSchedule(input.body)
  if (schedule === null) return unknown

  const nowMs = input.now.getTime()
  const dayStartMs = startOfUtcDay(input.now)
  const weekday = input.now.getUTCDay()

  const open = openWindow(schedule, nowMs, weekday, dayStartMs)
  if (open !== null) {
    const endMs = dayStartMs + open.endMin * MINUTE_MS
    const suffix = ` (${formatDuration(endMs - nowMs)})`
    return {
      line: `DeepSeek: peak${suffix}`,
      state: "peak",
      prefix: "DeepSeek: ",
      suffix,
      tone: "peak",
    }
  }

  const next = nextWindow(schedule, nowMs, weekday, dayStartMs)
  if (next === null) return unknown
  // The current off-peak run ends where the next peak window opens, which is
  // the moment the rate changes. Same quantity the colour escalates on, so the
  // figure in brackets and the colour of the word never disagree.
  const msUntilChange = next.startMs - nowMs
  const suffix = ` (${formatDuration(msUntilChange)})`
  return {
    line: `DeepSeek: off-peak${suffix}`,
    state: "off-peak",
    prefix: "DeepSeek: ",
    suffix,
    tone: toneForRunOut(msUntilChange / MINUTE_MS),
  }
}

function parseSchedule(body: string): Schedule | null {
  try {
    return parseCatalogSchedule(JSON.parse(body))
  } catch {
    return parsePageSchedule(body)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseCatalogSchedule(value: unknown): Schedule | null {
  if (!isRecord(value) || !Array.isArray(value.data)) return null

  let schedule: Schedule | null = null
  for (const model of value.data) {
    if (!isDeepSeekModel(model) || !isRecord(model.cost)) continue
    const text = model.cost.text
    const multipliers =
      isRecord(text) && Array.isArray(text.multipliers) ? text.multipliers : model.cost.multipliers
    if (!Array.isArray(multipliers)) continue

    for (const multiplier of multipliers) {
      if (!isRecord(multiplier) || typeof multiplier.factor !== "number" || multiplier.factor <= 1) continue
      const candidate = parseMultiplier(multiplier.when)
      if (candidate === null) return null
      if (schedule === null) schedule = candidate
      else if (!sameSchedule(schedule, candidate)) return null
    }
  }

  return schedule
}

function sameSchedule(a: Schedule, b: Schedule): boolean {
  if (a.days.size !== b.days.size || a.windows.length !== b.windows.length) return false
  if ([...a.days].some((day) => !b.days.has(day))) return false
  return a.windows.every(
    (window, index) =>
      window.startMin === b.windows[index]!.startMin && window.endMin === b.windows[index]!.endMin,
  )
}

function isDeepSeekModel(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (typeof value.canonical_id === "string") {
    return value.canonical_id.toLowerCase().startsWith("deepseek/")
  }
  return [value.id, value.family].some(
    (name) => typeof name === "string" && /^deepseek(?:[-/]|$)/i.test(name),
  )
}

function parseMultiplier(value: unknown): Schedule | null {
  if (!isRecord(value)) return null
  const utcDays = value.utc_days
  if (!isRecord(utcDays) || !Array.isArray(utcDays.in) || utcDays.in.length === 0) return null

  const days = new Set<number>()
  for (const day of utcDays.in) {
    if (typeof day !== "string") return null
    const name = day.toLowerCase()
    const weekday = WEEKDAY_NUMBERS[name] ?? (WEEKDAY_NAMES.includes(name) ? WEEKDAY_NAMES.indexOf(name) : undefined)
    if (weekday === undefined) return null
    days.add(weekday)
  }

  if (!Array.isArray(value.any)) return null
  const windows: Window[] = []
  for (const branch of value.any) {
    if (!isRecord(branch) || !Array.isArray(branch.all)) return null
    let startMin: number | null = null
    let endMin: number | null = null

    for (const condition of branch.all) {
      if (!isRecord(condition) || !isRecord(condition.utc_hours)) return null
      const hours = condition.utc_hours
      if (hours.gte !== undefined) {
        if (typeof hours.gte !== "string") return null
        startMin = parseUtcMinutes(hours.gte)
        if (startMin === null) return null
      }
      if (hours.lt !== undefined) {
        if (typeof hours.lt !== "string") return null
        endMin = parseUtcMinutes(hours.lt)
        if (endMin === null) return null
      }
    }

    if (startMin === null || endMin === null || startMin >= endMin) return null
    windows.push({ startMin, endMin })
  }

  if (windows.length === 0) return null
  windows.sort((a, b) => a.startMin - b.startMin)
  for (let index = 1; index < windows.length; index++) {
    if (windows[index]!.startMin < windows[index - 1]!.endMin) return null
  }

  return { windows, days }
}

function parseUtcMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (match === null) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function parsePageSchedule(html: string): Schedule | null {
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
 * Urgency of a state word.
 *
 * `urgent` and `warning` describe how close the current run of rates is to its
 * end: under five minutes, then under fifteen. `calm` is an off-peak run with
 * room left. `unknown` is not a rate and must not be coloured like one.
 */
export type LineTone = "peak" | "urgent" | "warning" | "calm" | "unknown"

/** Below this many minutes left in the current run, it is about to flip. */
export const URGENT_MINUTES = 5

/** Below this many minutes left, the flip is close enough to act on. */
export const WARNING_MINUTES = 15

function toneForRunOut(minutesLeft: number): LineTone {
  if (minutesLeft < URGENT_MINUTES) return "urgent"
  if (minutesLeft < WARNING_MINUTES) return "warning"
  return "calm"
}