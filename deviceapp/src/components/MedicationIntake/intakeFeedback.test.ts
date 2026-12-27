import assert from "node:assert/strict";
import test from "node:test";
import { parseIntakeFeedback } from "./intakeFeedback";

test("stores explicit self-report separately from its readable summary", () => {
  assert.deepEqual(parseIntakeFeedback("Bereits genommen. EINNAHMESTATUS: taken KATEGORIE: 2"), {
    conclusion: "Bereits genommen. KATEGORIE: 2", reportedIntake: "taken",
  });
  assert.equal(parseIntakeFeedback("Noch nicht. EINNAHMESTATUS: not_taken").reportedIntake, "not_taken");
});
test("never infers a confirmation from legacy prose, intent, invalid or conflicting fields", () => {
  for (const summary of [
    "Einnahme wurde bestätigt. KATEGORIE: 2",
    "Ich nehme sie später. EINNAHMESTATUS: unclear",
    "DONE: Danke.", "EINNAHMESTATUS: taken_maybe",
    "EINNAHMESTATUS: taken EINNAHMESTATUS: not_taken",
  ]) assert.equal(parseIntakeFeedback(summary).reportedIntake, "unclear");
});
