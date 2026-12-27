import assert from "node:assert/strict";
import test from "node:test";
import {
  isVideoCallAutoAcceptEnabled,
  VIDEO_CALL_AUTO_ACCEPT_DELAY_MS,
} from "./videoCallSettings";

test("video-call auto-accept is opt-in and waits 30 seconds", () => {
  assert.equal(VIDEO_CALL_AUTO_ACCEPT_DELAY_MS, 30_000);
  assert.equal(isVideoCallAutoAcceptEnabled(true), true);
  assert.equal(isVideoCallAutoAcceptEnabled(false), false);
  assert.equal(isVideoCallAutoAcceptEnabled(undefined), false);
  assert.equal(isVideoCallAutoAcceptEnabled("true"), false);
});
