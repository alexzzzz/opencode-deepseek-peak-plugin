/** Failed fetches wait this long before another attempt is due. */
export declare const RETRY_COOLDOWN_MS: number;
/** A single catalogue request is aborted after this long. */
export declare const FETCH_TIMEOUT_MS: number;
/**
 * Age of the cache entry in milliseconds, or `null` when there is no usable
 * entry: no body, no timestamp, or a timestamp in the future.
 *
 * A future timestamp comes from a backwards clock move or clock skew. Treating
 * it as absent avoids clamping its age to zero and keeping a stale schedule
 * alive beyond the day it was fetched for.
 */
export declare function cacheAgeMs(body: string | null, fetchedAtMs: number, nowMs: number): number | null;
export interface RefreshPolicyInput {
    /** The cached catalogue body, or `null` when nothing was fetched. */
    readonly body: string | null;
    /** Epoch milliseconds of the fetch that produced `body`; 0 when absent. */
    readonly fetchedAtMs: number;
    /** The moment to decide for. Never read from the host clock here. */
    readonly nowMs: number;
    /** Whether a fetch is already running. */
    readonly inFlight: boolean;
    /** Epoch milliseconds of the last failed attempt, or `null` after success. */
    readonly lastFailedAtMs: number | null;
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
export declare function shouldFetchSchedule(input: RefreshPolicyInput): boolean;
