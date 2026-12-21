import { describe, expect, test } from "bun:test"

import { assertSupportedHost, SUPPORTED_OPENCODE_RANGE } from "../src/version-guard"

function errorFrom(version: string): string {
  try {
    assertSupportedHost(version)
  } catch (error) {
    return (error as Error).message
  }
  return ""
}

describe("opencode version guard", () => {
  const supported = [
    ["the minimum supported version", "2.0.0"],
    ["an ordinary 2.x version", "2.0.28"],
    ["another ordinary 2.x version", "2.9.9"],
    ["a prerelease suffix", "2.1.0-beta.1"],
    ["a build suffix", "2.0.0+build.5"],
    ["both prerelease and build suffixes", "2.5.3-rc.1+exp.sha.5114f85"],
    ["surrounding whitespace", "  2.0.28  "],
  ] as const

  for (const [name, version] of supported) {
    test(`accepts ${name} (${JSON.stringify(version)})`, () => {
      expect(() => assertSupportedHost(version)).not.toThrow()
    })
  }

  const unsupported = [
    ["a prerelease of the minimum (beta)", "2.0.0-beta.1"],
    ["a prerelease of the minimum (alpha)", "2.0.0-alpha"],
    ["a prerelease of the minimum (numeric)", "2.0.0-0"],
    ["below the minimum", "1.99.99"],
    ["the major before 2.x", "0.9.9"],
    ["the next major", "3.0.0"],
    ["a prerelease of the next major", "3.0.0-beta.1"],
    ["well above the range", "4.2.1"],
  ] as const

  for (const [name, version] of unsupported) {
    test(`rejects ${name} (${version}) with a readable error`, () => {
      const message = errorFrom(version)
      expect(message).toContain(`opencode ${version} is outside the supported range ${SUPPORTED_OPENCODE_RANGE}`)
      expect(message).toContain("Refusing to render a rate on an unverified host.")
    })
  }

  const malformed = [
    ["an empty string", ""],
    ["a non-version word", "abc"],
    ["only the major", "2"],
    ["only major and minor", "2.0"],
    ["a leading v", "v2.0.0"],
    ["four numeric components", "2.0.0.1"],
    ["a space in the version", "2.0.0 beta"],
    ["an empty prerelease suffix", "2.0.0-"],
    ["an empty build suffix", "2.0.0+"],
    ["non-numeric components", "2.x.0"],
  ] as const

  for (const [name, version] of malformed) {
    test(`rejects ${name} (${JSON.stringify(version)}) as unreadable`, () => {
      const message = errorFrom(version)
      expect(message).toContain(`cannot read an opencode version from "${version}"`)
      expect(message).toContain(`support for ${SUPPORTED_OPENCODE_RANGE} is unverified`)
    })
  }
})
