export type BumpKind = "patch" | "minor" | "major"

export function parseVersion(version: string): number[]
export function nextVersion(version: string, kind: BumpKind): string
export function compareVersions(a: string, b: string): number
export function selectPublishVersion(input: {
  currentVersion: string
  bump: BumpKind
  existingVersions: readonly string[]
  latest: string | null | undefined
}): string
