import assert from "node:assert/strict";
import test from "node:test";
import { accessDenied, matchingProfile } from "./offlineProfile";

test("the offline profile is time limited and bound to the exact pairing", () => {
  const pair = { deviceId: "test", pairedAt: "first", deviceApiKey: "test" };
  const raw = JSON.stringify({ deviceId: "test", pairedAt: "first", patientId: "anna", syncedAt: 50 });
  assert.equal(matchingProfile(raw, pair, 100), "anna");
  assert.equal(matchingProfile(raw, pair, 86400100), null);
  assert.equal(matchingProfile(raw, pair, 20), null);
  assert.equal(matchingProfile(raw, { ...pair, pairedAt: "second" }, 100), null);
  assert.equal(matchingProfile(raw, { ...pair, deviceId: "different" }, 100), null);
  assert.equal(matchingProfile(raw, null, 100), null);
  assert.equal(matchingProfile("invalid", pair, 100), null);
});

test("access denial takes precedence over stale data, including non-JSON responses", () => {
  for (const status of [401, 403]) {
    assert.equal(accessDenied({ status }), true);
    assert.equal(accessDenied({ status: "PARSING_ERROR", originalStatus: status }), true);
  }
  for (const status of ["FETCH_ERROR", "TIMEOUT_ERROR", 503, 429]) assert.equal(accessDenied({ status }), false);
  assert.equal(accessDenied(undefined), false);
});
