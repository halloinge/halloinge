/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { deviceCredentialVerificationFromStatus } from "./deviceCredentialVerification";

test("accepts successful credential verification responses", () => {
  assert.equal(deviceCredentialVerificationFromStatus(200), "valid");
  assert.equal(deviceCredentialVerificationFromStatus(204), "valid");
});

test("invalidates credentials only after an authentication rejection", () => {
  assert.equal(deviceCredentialVerificationFromStatus(401), "invalid");
  assert.equal(deviceCredentialVerificationFromStatus(403), "invalid");
});

test("keeps credentials during temporary or ambiguous API failures", () => {
  for (const status of [404, 408, 429, 500, 502, 503, 504]) {
    assert.equal(
      deviceCredentialVerificationFromStatus(status),
      "unavailable",
      `expected HTTP ${status} to preserve the credential`,
    );
  }
});
