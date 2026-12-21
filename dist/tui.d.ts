import type { Plugin } from "@opencode/plugin/tui";
import { SCHEDULE_URL } from "./peak-line.js";
import { SUPPORTED_OPENCODE_RANGE } from "./version-guard.js";
export { SCHEDULE_URL, SUPPORTED_OPENCODE_RANGE };
/**
 * The only place a render slot is named. Moving the line to another slot is a
 * change to this token alone.
 */
export declare const SIDEBAR_SLOT = "sidebar.content";
/** Fallback slot used when the sidebar slot does not mount (narrow terminals). */
export declare const STATUS_SLOT = "prompt.footer.status";
/** Durable storage key holding the last verified catalog body. */
export declare const SCHEDULE_CACHE_KEY = "deepseek-peak-schedule-v2";
/** How often the line is re-evaluated. */
export declare const TICK_INTERVAL_MS = 30000;
declare const mod: Plugin.Definition;
export default mod;
