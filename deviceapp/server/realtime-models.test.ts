import assert from "node:assert/strict";
import test from "node:test";
import {
  configuredRealtimeModel,
  DEFAULT_REALTIME_MODEL,
} from "./realtime-models";

test("allows only the billed Realtime model variants", () => {
  assert.equal(DEFAULT_REALTIME_MODEL, "gpt-realtime-2.1");
  assert.equal(
    configuredRealtimeModel("gpt-realtime-2.1-mini"),
    "gpt-realtime-2.1-mini",
  );
  assert.equal(configuredRealtimeModel("gpt-unknown"), DEFAULT_REALTIME_MODEL);
});
