/**
 * The tested seam: page body + moment + cache age in, sidebar line out.
 *
 * Everything this module needs to vary is a parameter. It never reads the host
 * clock and never reads the host timezone, so the same inputs render the same
 * line on Windows, macOS and Linux.
 */
export declare const UNKNOWN_LINE = "DeepSeek: unknown";
/**
 * A cache entry older than this is treated as no entry at all.
 *
 * Exported so the wiring decides to re-fetch on the same threshold the seam
 * decides to render `unknown` on. Two copies of this number would let the
 * plugin refetch on a schedule that disagrees with what it displays.
 */
export declare const MAX_CACHE_AGE_MS: number;
export interface SidebarLineInput {
    /** The fetched page body. `null` when no fetch has ever succeeded. */
    readonly body: string | null;
    /** The moment the line is rendered for. Never read from the host clock. */
    readonly now: Date;
    /** Age of the cached body in milliseconds. `null` when there is no entry. */
    readonly cacheAgeMs: number | null;
}
export declare function renderSidebarLine(input: SidebarLineInput): string;
