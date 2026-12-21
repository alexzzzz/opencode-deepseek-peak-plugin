import { describe, expect, test } from "bun:test"

import { selectPublishVersion } from "../scripts/publish-version.mjs"

describe("publish version selection", () => {
  const cases = [
    {
      name: "a first publish without latest publishes the current version",
      currentVersion: "0.1.0",
      bump: "patch",
      existingVersions: [],
      latest: null,
      expected: "0.1.0",
    },
    {
      name: "a first publish with an undefined latest is allowed",
      currentVersion: "0.1.0",
      bump: "patch",
      existingVersions: [],
      latest: undefined,
      expected: "0.1.0",
    },
    {
      name: "an already-published version bumps once",
      currentVersion: "1.0.0",
      bump: "patch",
      existingVersions: ["1.0.0"],
      latest: "1.0.0",
      expected: "1.0.1",
    },
    {
      name: "consecutive published versions advance further",
      currentVersion: "1.0.0",
      bump: "patch",
      existingVersions: ["1.0.0", "1.0.1", "1.0.2"],
      latest: "1.0.2",
      expected: "1.0.3",
    },
    {
      name: "a minor bump skips to the next unpublished minor",
      currentVersion: "1.2.3",
      bump: "minor",
      existingVersions: ["1.2.3", "1.3.0"],
      latest: "1.3.0",
      expected: "1.4.0",
    },
    {
      name: "a major bump skips to the next unpublished major",
      currentVersion: "1.2.3",
      bump: "major",
      existingVersions: ["1.2.3", "2.0.0"],
      latest: "2.0.0",
      expected: "3.0.0",
    },
    {
      name: "a newer unpublished checkout version is published as-is",
      currentVersion: "1.1.0",
      bump: "patch",
      existingVersions: ["1.0.0"],
      latest: "1.0.0",
      expected: "1.1.0",
    },
  ] as const

  for (const row of cases) {
    test(row.name, () => {
      expect(
        selectPublishVersion({
          currentVersion: row.currentVersion,
          bump: row.bump,
          existingVersions: row.existingVersions,
          latest: row.latest,
        }),
      ).toBe(row.expected)
    })
  }

  test("refuses a candidate equal to registry latest", () => {
    expect(() =>
      selectPublishVersion({
        currentVersion: "1.0.1",
        bump: "patch",
        existingVersions: ["1.0.0"],
        latest: "1.0.1",
      }),
    ).toThrow(/not newer than registry latest 1\.0\.1/)
  })

  test("refuses a stale checkout whose candidate is older than latest", () => {
    expect(() =>
      selectPublishVersion({
        currentVersion: "0.9.5",
        bump: "patch",
        existingVersions: ["1.0.0"],
        latest: "1.0.0",
      }),
    ).toThrow(/not newer than registry latest 1\.0\.0/)
  })

  test("refuses a stale checkout even after a bump stays behind latest", () => {
    expect(() =>
      selectPublishVersion({
        currentVersion: "0.9.0",
        bump: "patch",
        existingVersions: ["0.9.0", "1.0.0"],
        latest: "1.0.0",
      }),
    ).toThrow(/not newer than registry latest 1\.0\.0/)
  })
})
