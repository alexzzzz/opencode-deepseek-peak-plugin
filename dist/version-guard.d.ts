/**
 * The opencode version guard, kept pure so its parsing and range comparison
 * can be tested against the host clock and the host API surface.
 */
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
/**
 * Refuses to load on a host this plugin has not been reasoned about.
 *
 * A silent plugin is the failure mode the spec calls out: a user would see no
 * line and have no way to tell a broken plugin from a hidden sidebar.
 */
export declare function assertSupportedHost(version: string): void;
