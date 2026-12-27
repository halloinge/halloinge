import assert from "node:assert/strict";
import test from "node:test";
import { lastMonth } from "./assistantDays";

test("assistant history accepts only daily counters in the local 30-day period", () => {
  const raw = JSON.stringify({ "2026-03-31": 3, "2026-03-02": 1, "2026-03-01": 90, "2026-03-04": -1,
    "2026-04-01": 17, "2026-03-06": "invalid", unrelated: "text" });
  const result = lastMonth(raw, new Date("2026-03-30T22:01:00Z"), "Europe/Berlin");
  assert.equal(Object.keys(result).length, 30);
  assert.equal(result["2026-03-31"], 3);
  assert.equal(Object.values(result).reduce((sum, n) => sum + n, 0), 4);
  assert.equal(result["2026-03-01"], undefined);
  assert.equal(result["2026-04-01"], undefined);
});
