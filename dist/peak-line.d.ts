/**
 * The tested seam: catalogue body + moment + cache age in, sidebar line out.
 *
 * Everything this module needs to vary is a parameter. It never reads the host
 * clock and never reads the host timezone, so the same inputs render the same
 * line on Windows, macOS and Linux.
 */
export declare const UNKNOWN_LINE = "DeepSeek: unknown";
/** The public Go catalog that carries the current DeepSeek price multipliers. */
export declare const SCHEDULE_URL = "https://opencode.ai/inference/go/v1/models";
/**
 * A cache entry older than this is treated as no entry at all.
 *
 * Exported so the wiring decides to re-fetch on the same threshold the seam
 * decides to render `unknown` on. Two copies of this number would let the
 * plugin refetch on a schedule that disagrees with what it displays.
 */
export declare const MAX_CACHE_AGE_MS: number;
export interface SidebarLineInput {
    /** The fetched schedule body. `null` when no fetch has ever succeeded. */
    readonly body: string | null;
    /** The moment the line is rendered for. Never read from the host clock. */
    readonly now: Date;
    /** Age of the cached body in milliseconds. `null` when there is no entry. */
    readonly cacheAgeMs: number | null;
}
export declare function renderSidebarLine(input: SidebarLineInput): string;
/** The line split so the state word can be coloured on its own. */
export interface ScheduleView {
    /** The whole line, exactly as a reader sees it. */
    readonly line: string;
    /** The state word, or `"unknown"`. */
    readonly state: "peak" | "off-peak" | "unknown";
    /** `DeepSeek: ` */
    readonly prefix: string;
    /** ` (1h 44m)`, empty when the state is unknown. */
    readonly suffix: string;
    /** Urgency of the state word. */
    readonly tone: LineTone;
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
export declare function evaluateSchedule(input: SidebarLineInput): ScheduleView;
/**
 * Whether the body carries a DeepSeek schedule the line seam can evaluate.
 *
 * Shared by the refresh policy and the refresh write gate so both ask the same
 * question through the one parser the line uses.
 */
export declare function hasParseableSchedule(body: string | null): boolean;
/**
 * Urgency of a state word.
 *
 * `urgent` and `warning` describe how close the current run of rates is to its
 * end: under five minutes, then up to fifteen minutes inclusive. `calm` is an
 * off-peak run with room left. `unknown` is not a rate and must not be coloured
 * like one.
 */
export type LineTone = "peak" | "urgent" | "warning" | "calm" | "unknown";
/** Under this many minutes left in the current run, it is about to flip. */
export declare const URGENT_MINUTES = 5;
/** At or under this many minutes left, the flip is close enough to act on. */
export declare const WARNING_MINUTES = 15;
