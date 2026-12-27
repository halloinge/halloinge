/// <reference types="node" />
import assert from "node:assert/strict";
import test from "node:test";
import { resolveCompanionCallConnection as resolve } from "./signalingConfig";

const input = {
  companionDeviceToken: "avmk_" + "a".repeat(64),
  deviceId: "b".repeat(24),
  browserLocation: "https://device.example/menu/call?callUser=untrusted",
};

test("uses the paired record and sends no identity in the same-origin upgrade URL", () => {
  assert.deepEqual(resolve(input), {
    userId: "device." + input.deviceId,
    signalingUrl: "wss://device.example/calls",
    deviceId: input.deviceId,
    deviceToken: input.companionDeviceToken,
  });
  assert.equal(resolve({ ...input, browserLocation: "http://localhost:3203/" })?.signalingUrl, "ws://localhost:3203/calls");
});

test("rejects unpaired callers, hardware serials and invalid origins", () => {
  assert.equal(resolve({ ...input, companionDeviceToken: "" }), null);
  assert.equal(resolve({ ...input, deviceId: "serial" }), null);
  for (const browserLocation of ["file:///tmp", "https://user:pass@example.com", "invalid"]) {
    assert.equal(resolve({ ...input, browserLocation }), null);
  }
});
