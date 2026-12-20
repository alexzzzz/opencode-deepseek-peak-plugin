import type { Plugin } from "@opencode/plugin/tui";
import { SCHEDULE_URL } from "./peak-line.js";
export { SCHEDULE_URL };
/**
 * The only place a render slot is named. Moving the line to another slot is a
 * change to this token alone.
 */
export declare const SIDEBAR_SLOT = "sidebar.content";
/** Fallback slot used when the sidebar slot does not mount (narrow terminals). */
export declare const STATUS_SLOT = "prompt.footer.status";
/**
 * The opencode versions this plugin supports.
 *
 * The V2 host reads no plugin `engines` field, so the range is enforced in
 * setup against `context.app.version`. The surfaces used here — `ui.slot`,
 * `storage.store`, `app.version` — are V2 API, so the range is the whole 2.x
 * line. The upper bound is what lets the guard fail at all; without it the
 * guard could never report an incompatible host.
 */
export declare const SUPPORTED_OPENCODE_RANGE = ">=2.0.0 <3.0.0";
/** Durable storage key holding the last verified catalog body. */
export declare const SCHEDULE_CACHE_KEY = "deepseek-peak-schedule-v2";
/** How often the line is re-evaluated. */
export declare const TICK_INTERVAL_MS = 30000;
declare const mod: Plugin.Definition;
export default mod;
