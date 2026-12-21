// Pure version selection for the registry publish script. Kept separate from
// scripts/publish-registry.mjs so the decision can be tested without touching
// the filesystem, the registry, or SSH.

export function parseVersion(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (!m) throw new Error(`unsupported version "${version}"`)
  return m.slice(1).map(Number)
}

export function nextVersion(version, kind) {
  let [major, minor, patch] = parseVersion(version)
  if (kind === "major") {
    major += 1
    minor = 0
    patch = 0
  } else if (kind === "minor") {
    minor += 1
    patch = 0
  } else if (kind === "patch") {
    patch += 1
  } else {
    throw new Error(`unknown bump "${kind}"; expected patch, minor or major`)
  }
  return `${major}.${minor}.${patch}`
}

export function compareVersions(a, b) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  for (let index = 0; index < 3; index++) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

/**
 * Choose the version to publish.
 *
 * If the current version is already published, advance it with the requested
 * bump until an unpublished version is found. Refuse a chosen version that is
 * not newer than the registry's `latest` tag, so a stale checkout cannot move
 * the tag backwards. An absent `latest` (a first publish) allows any candidate.
 */
export function selectPublishVersion({ currentVersion, bump, existingVersions, latest }) {
  if (!["patch", "minor", "major"].includes(bump)) {
    throw new Error(`unknown bump "${bump}"; expected patch, minor or major`)
  }
  parseVersion(currentVersion)
  const published = new Set(existingVersions ?? [])

  let candidate = currentVersion
  if (published.has(candidate)) {
    do {
      candidate = nextVersion(candidate, bump)
    } while (published.has(candidate))
  }

  if (latest !== null && latest !== undefined) {
    parseVersion(latest)
    if (compareVersions(candidate, latest) <= 0) {
      throw new Error(
        `selected version ${candidate} is not newer than registry latest ${latest}; refusing to move latest backwards`,
      )
    }
  }

  return candidate
}
