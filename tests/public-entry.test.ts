import { describe, expect, test } from "bun:test"

import * as lineSeam from "../src/peak-line"
import * as tuiEntry from "../src/tui"

describe("published entry surface", () => {
  test("the TUI entry exposes only the plugin definition", () => {
    expect(Object.keys(tuiEntry).sort()).toEqual(["default"])
    expect(typeof tuiEntry.default.setup).toBe("function")
  })

  test("the line seam hides internal constants while keeping the shared seam names", () => {
    const exports = Object.keys(lineSeam)
    expect(exports).not.toContain("UNKNOWN_LINE")
    expect(exports).not.toContain("URGENT_MINUTES")
    expect(exports).not.toContain("WARNING_MINUTES")
    expect(exports).toEqual(
      expect.arrayContaining([
        "SCHEDULE_URL",
        "MAX_CACHE_AGE_MS",
        "renderSidebarLine",
        "evaluateSchedule",
        "hasParseableSchedule",
      ]),
    )
  })
})
