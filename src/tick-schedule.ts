/**
 * UTC-minute boundary scheduling for the TUI line.
 *
 * Peak and off-peak rate changes land on whole UTC minutes, so the line is
 * re-evaluated at each minute boundary instead of on a rolling interval that
 * would lag a transition by up to a full interval. The moment is supplied by
 * the caller; this module never reads the clock itself.
 */

const MINUTE_MS = 60_000

/**
 * Milliseconds from `nowMs` to the next whole UTC minute boundary.
 *
 * A moment exactly on a boundary waits for the following minute rather than
 * returning zero, so a boundary tick rescheduling from its own moment never
 * loops on the same boundary.
 */
export function msUntilNextUtcMinuteBoundary(nowMs: number): number {
  const elapsedInMinute = ((nowMs % MINUTE_MS) + MINUTE_MS) % MINUTE_MS
  return MINUTE_MS - elapsedInMinute
}
