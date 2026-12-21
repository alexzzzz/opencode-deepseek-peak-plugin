/**
 * The opencode version guard, kept pure so its parsing and range comparison
 * can be tested against the host clock and the host API surface.
 */

type Version = readonly [major: number, minor: number, patch: number]

/** The lowest supported opencode version, inclusive. */
const MIN_SUPPORTED_OPENCODE_VERSION: Version = [2, 0, 0]

/** The first opencode version outside the supported range, exclusive. */
const EXCLUSIVE_UPPER_OPENCODE_VERSION: Version = [3, 0, 0]

/**
 * The opencode versions this plugin supports.
 *
 * The V2 host reads no plugin `engines` field, so the range is enforced in
 * setup against `context.app.version`. The surfaces used here — `ui.slot`,
 * `storage.store`, `app.version` — are V2 API, so the range is the whole 2.x
 * line. The upper bound is what lets the guard fail at all; without it the
 * guard could never report an incompatible host.
 */
export const SUPPORTED_OPENCODE_RANGE =
  `>=${MIN_SUPPORTED_OPENCODE_VERSION.join(".")} <${EXCLUSIVE_UPPER_OPENCODE_VERSION.join(".")}`

/** `2.0.28`, tolerating a prerelease and/or build suffix, nothing else. */
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

/** One term of a range: `>=` or `<` followed by an exact numeric triple. */
const COMPARATOR_PATTERN = /^(>=|<)(\d+)\.(\d+)\.(\d+)$/

function compare(a: Version, b: Version): number {
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index]! - b[index]!
  }
  return 0
}

const COMPARISONS: Record<">=" | "<", (a: Version, b: Version) => boolean> = {
  ">=": (a, b) => compare(a, b) >= 0,
  "<": (a, b) => compare(a, b) < 0,
}

function parseRange(range: string): readonly ((version: Version) => boolean)[] {
  return range
    .split(/\s+/)
    .filter((term) => term.length > 0)
    .map((term) => {
      const match = COMPARATOR_PATTERN.exec(term)
      if (match === null) {
        throw new Error(
          `opencode-deepseek-peak-plugin: "${term}" in ${SUPPORTED_OPENCODE_RANGE} is not a version range term.`,
        )
      }
      const target: Version = [Number(match[2]), Number(match[3]), Number(match[4])]
      const compareToTarget = COMPARISONS[match[1] as ">=" | "<"]
      return (version: Version) => compareToTarget(version, target)
    })
}

/**
 * Refuses to load on a host this plugin has not been reasoned about.
 *
 * A silent plugin is the failure mode the spec calls out: a user would see no
 * line and have no way to tell a broken plugin from a hidden sidebar.
 */
export function assertSupportedHost(version: string): void {
  const match = VERSION_PATTERN.exec(version.trim())
  if (match === null) {
    throw new Error(
      `opencode-deepseek-peak-plugin: cannot read an opencode version from "${version}", so ` +
        `support for ${SUPPORTED_OPENCODE_RANGE} is unverified. Refusing to render a rate.`,
    )
  }

  const current: Version = [Number(match[1]), Number(match[2]), Number(match[3])]
  const withinRange = parseRange(SUPPORTED_OPENCODE_RANGE).every((test) => test(current))
  // SemVer sorts a prerelease below its release, so a 2.0.0 prerelease is
  // below the minimum even though its numeric triple matches.
  const prereleaseOfMinimum = match[4] !== undefined && compare(current, MIN_SUPPORTED_OPENCODE_VERSION) === 0
  if (!withinRange || prereleaseOfMinimum) {
    throw new Error(
      `opencode-deepseek-peak-plugin: opencode ${version} is outside the supported range ` +
        `${SUPPORTED_OPENCODE_RANGE}. Refusing to render a rate on an unverified host.`,
    )
  }
}
