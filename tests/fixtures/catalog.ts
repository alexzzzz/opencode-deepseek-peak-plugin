import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

/** Public Go model catalog carrying DeepSeek's structured price multipliers. */
export const MODELS = readFileSync(fileURLToPath(new URL("./go-models.json", import.meta.url)), "utf8")

/** A copy of the catalog whose only DeepSeek multiplier names one weekday. */
export function inheritedWeekdayBody(weekday: string): string {
  const body = JSON.parse(MODELS)
  body.data[0].cost.text.multipliers[0].when.utc_days.in = [weekday]
  return JSON.stringify(body)
}
