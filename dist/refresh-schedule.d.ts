/**
 * Refresh orchestration for the TUI wiring.
 *
 * Fetching the catalog, deciding whether the body may enter durable storage,
 * and repainting the shared view after a successful write live here, behind
 * injected fetch, cache update, clock and displayed-moment inputs. The module
 * has no JSX and no host dependencies, so its tests run offline.
 */
import { type ScheduleView } from "./peak-line.js";
/** The durable cache entry shape the host store persists. */
export interface ScheduleCache {
    /** The fetched catalog body, or null when no fetch has ever succeeded. */
    body: string | null;
    /** Epoch milliseconds of the fetch that produced `body`; 0 when there is none. */
    fetchedAtMs: number;
}
/** The part of a fetch response the write gate reads. */
export interface CatalogResponse {
    readonly ok: boolean;
    readonly status: number;
    text(): Promise<string>;
}
export interface ScheduleRefreshInput {
    /** HTTP fetch, injected so tests never reach the network. */
    readonly fetch: (url: string, init: {
        signal: AbortSignal;
    }) => Promise<CatalogResponse>;
    /** Write a draft of the durable cache entry. */
    readonly updateCache: (mutate: (draft: ScheduleCache) => void) => Promise<void>;
    /** Current epoch milliseconds, injected so tests pin time. */
    readonly nowMs: () => number;
    /** Cancels the request. */
    readonly signal: AbortSignal;
    /** Publish the current moment so the shared view repaints immediately. */
    readonly setDisplayedNowMs: (nowMs: number) => void;
}
export interface EffectiveDisplayedMomentInput {
    /** The instance's last ticked moment. */
    readonly tickedNowMs: number;
    /** Epoch milliseconds of the fetch that produced the cached body; 0 when none. */
    readonly fetchedAtMs: number;
    /** The current wall-clock moment supplied by the host wiring. */
    readonly wallNowMs: number;
}
/**
 * The moment the shared schedule view evaluates at.
 *
 * The shared view is reactive to the durable cache, so another instance's
 * fresh entry can arrive between this instance's ticks. Taking the later of
 * the ticked moment and the fetch timestamp advances a stalled tick to the
 * new entry, while capping the fetch timestamp at the wall clock keeps a
 * genuinely future-dated entry rendering `unknown`.
 */
export declare function effectiveDisplayedNowMs(input: EffectiveDisplayedMomentInput): number;
export interface ScheduleViewInput {
    readonly body: string | null;
    readonly fetchedAtMs: number;
    /** The displayed moment, never read from the host clock here. */
    readonly nowMs: number;
}
/** The shared schedule view at the displayed moment for the cached entry. */
export declare function scheduleView(input: ScheduleViewInput): ScheduleView;
/**
 * Fetch the catalog and store it. A rejected body throws before the durable
 * cache or the displayed moment is touched.
 */
export declare function refreshSchedule(input: ScheduleRefreshInput): Promise<void>;
