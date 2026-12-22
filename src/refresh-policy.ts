/**
 * Pure refresh policy for the TUI wiring.
 *
 * The wiring asks this module whether a catalogue fetch is due, using explicit
 * inputs: the durable cache, the current time, whether a request is already in
 * flight, and when the last failed attempt happened. It never reads the host
 * clock and never touches the network.
 */
import { hasParseableSchedule, MAX_CACHE_AGE_MS } from "./peak-line.js"

/** Failed fetches wait this long before another attempt is due. */
export const RETRY_COOLDOWN_MS = 5 * 60 * 1000

/** A single catalogue request is aborted after this long. */
export const FETCH_TIMEOUT_MS = 15 * 1000

/**
 * Age of the cache entry in milliseconds, or `null` when there is no usable
 * entry: no body, no timestamp, or a timestamp in the future.
 *
 * A future timestamp comes from a backwards clock move or clock skew. Treating
 * it as absent avoids clamping its age to zero and keeping a stale schedule
 * alive beyond the day it was fetched for.
 */
export function cacheAgeMs(body: string | null, fetchedAtMs: number, nowMs: number): number | null {
  if (body === null || fetchedAtMs <= 0 || nowMs < fetchedAtMs) return null
  return nowMs - fetchedAtMs
}

export interface RefreshPolicyInput {
  /** The cached catalogue body, or `null` when nothing was fetched. */
  readonly body: string | null
  /** Epoch milliseconds of the fetch that produced `body`; 0 when absent. */
  readonly fetchedAtMs: number
  /** The moment to decide for. Never read from the host clock here. */
  readonly nowMs: number
  /** Whether a fetch is already running. */
  readonly inFlight: boolean
  /** Epoch milliseconds of the last failed attempt, or `null` after success. */
  readonly lastFailedAtMs: number | null
}

/**
 * Whether a catalogue fetch is due now.
 *
 * A fresh cache suppresses the fetch only when its body evaluates to a real
 * schedule at the supplied moment. Missing, expired, future-dated, failed, or
 * unparseable caches are due unless a request is already in flight or the last
 * failed attempt is still inside the retry cooldown.
 *
 * A last failure timestamp in the future, from a backwards clock move or clock
 * skew, means there is no active cooldown so the next tick can retry. Treating
 * it as absent avoids clamping a negative elapsed time to zero, which would
 * extend suppression by the cooldown once the clock catches up.
 */
export function shouldFetchSchedule(input: RefreshPolicyInput): boolean {
  if (input.inFlight) return false

  const ageMs = cacheAgeMs(input.body, input.fetchedAtMs, input.nowMs)
  if (ageMs !== null && ageMs <= MAX_CACHE_AGE_MS && hasParseableSchedule(input.body)) {
    return false
  }

  if (
    input.lastFailedAtMs !== null &&
    input.nowMs >= input.lastFailedAtMs &&
    input.nowMs - input.lastFailedAtMs < RETRY_COOLDOWN_MS
  ) {
    return false
  }

  return true
}
