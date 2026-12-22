import { describe, expect, test } from "bun:test"

import { MAX_CACHE_AGE_MS } from "../src/peak-line"
import { RETRY_COOLDOWN_MS, cacheAgeMs, shouldFetchSchedule, type RefreshPolicyInput } from "../src/refresh-policy"
import { MODELS, inheritedWeekdayBody } from "./fixtures/catalog"

const UNPARSEABLE_BODY = '{"data":[]}'

const NOW = Date.parse("2026-10-12T12:00:00Z")
const BODY = MODELS

function input(overrides: Partial<RefreshPolicyInput> = {}): RefreshPolicyInput {
  return {
    body: BODY,
    fetchedAtMs: NOW - 60 * 60 * 1000,
    nowMs: NOW,
    inFlight: false,
    lastFailedAtMs: null,
    ...overrides,
  }
}

describe("refresh policy", () => {
  const cases: readonly (readonly [string, RefreshPolicyInput, boolean])[] = [
    ["an absent cache is due", input({ body: null, fetchedAtMs: 0 }), true],
    ["a body without a fetch timestamp is due", input({ fetchedAtMs: 0 }), true],
    ["a fresh cache is not due", input(), false],
    ["a fresh cache with an unparseable body is due", input({ body: UNPARSEABLE_BODY }), true],
    ["a fresh cache with a malformed body is due", input({ body: "not json" }), true],
    [
      "a fresh cache holding a weekday named constructor is due",
      input({ body: inheritedWeekdayBody("constructor") }),
      true,
    ],
    [
      "a fresh cache holding a weekday named __proto__ is due",
      input({ body: inheritedWeekdayBody("__proto__") }),
      true,
    ],
    [
      "a fresh cache holding an inherited weekday is due after the retry cooldown",
      input({ body: inheritedWeekdayBody("constructor"), lastFailedAtMs: NOW - RETRY_COOLDOWN_MS }),
      true,
    ],
    [
      "a fresh unparseable cache inside the retry cooldown suppresses retry",
      input({ body: UNPARSEABLE_BODY, lastFailedAtMs: NOW - (RETRY_COOLDOWN_MS - 1) }),
      false,
    ],
    ["a cache exactly one day old is still fresh", input({ fetchedAtMs: NOW - MAX_CACHE_AGE_MS }), false],
    ["a cache older than one day is due", input({ fetchedAtMs: NOW - MAX_CACHE_AGE_MS - 1 }), true],
    ["a timestamp in the future is due", input({ fetchedAtMs: NOW + 60_000 }), true],
    [
      "a future-timestamped cache is still due with a parseable body",
      input({ fetchedAtMs: NOW + 25 * 60 * 60 * 1000 }),
      true,
    ],
    [
      "a failed attempt inside the cooldown suppresses retry",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW - (RETRY_COOLDOWN_MS - 1) }),
      false,
    ],
    [
      "a failed attempt for an expired cache inside the cooldown suppresses retry",
      input({ fetchedAtMs: NOW - MAX_CACHE_AGE_MS - 1, lastFailedAtMs: NOW - 60_000 }),
      false,
    ],
    [
      "a failed attempt at the cooldown boundary retries",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW - RETRY_COOLDOWN_MS }),
      true,
    ],
    [
      "a failed attempt after the cooldown retries",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW - RETRY_COOLDOWN_MS - 1 }),
      true,
    ],
    [
      "a failed attempt at the current time suppresses retry",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW }),
      false,
    ],
    [
      "a failed attempt one hour in the future does not suppress retry",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW + 60 * 60 * 1000 }),
      true,
    ],
    [
      "a failed attempt one millisecond in the future does not suppress retry",
      input({ body: null, fetchedAtMs: 0, lastFailedAtMs: NOW + 1 }),
      true,
    ],
    [
      "a fresh unparseable cache with a future failed attempt is due",
      input({ body: UNPARSEABLE_BODY, lastFailedAtMs: NOW + 60 * 60 * 1000 }),
      true,
    ],
    [
      "a future failed attempt with an expired cache is due",
      input({
        fetchedAtMs: NOW - MAX_CACHE_AGE_MS - 1,
        lastFailedAtMs: NOW + 60 * 60 * 1000,
      }),
      true,
    ],
    [
      "a fresh cache suppresses fetch regardless of a future failed attempt",
      input({ fetchedAtMs: NOW - 60_000, lastFailedAtMs: NOW + 60 * 60 * 1000 }),
      false,
    ],
    [
      "a success clears the failure state so fresh cache suppresses fetch",
      input({ fetchedAtMs: NOW - 60_000, lastFailedAtMs: null }),
      false,
    ],
    [
      "after a success, expiry later in the session is due without an old cooldown",
      input({ fetchedAtMs: NOW - MAX_CACHE_AGE_MS - 1, lastFailedAtMs: null }),
      true,
    ],
    ["an in-flight fetch suppresses another for an absent cache", input({ body: null, fetchedAtMs: 0, inFlight: true }), false],
    [
      "an in-flight fetch suppresses another for an expired cache",
      input({ fetchedAtMs: NOW - MAX_CACHE_AGE_MS - 1, inFlight: true }),
      false,
    ],
  ]

  for (const [name, policyInput, expected] of cases) {
    test(name, () => {
      expect(shouldFetchSchedule(policyInput)).toBe(expected)
    })
  }
})

describe("cache age", () => {
  test("returns the elapsed age for a usable entry", () => {
    expect(cacheAgeMs(BODY, NOW - 1234, NOW)).toBe(1234)
  })

  test("returns null for an absent, untimestamped, or future-dated entry", () => {
    expect(cacheAgeMs(null, NOW - 1234, NOW)).toBeNull()
    expect(cacheAgeMs(BODY, 0, NOW)).toBeNull()
    expect(cacheAgeMs(BODY, NOW + 1, NOW)).toBeNull()
  })
})
