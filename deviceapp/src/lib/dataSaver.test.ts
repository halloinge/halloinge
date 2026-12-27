import assert from "node:assert/strict";
import test from "node:test";
import { allowLargeTransfers, dataSaverFrame, largeAttachment } from "./dataSaver";

test("large or unknown media wait until an unmetered connection is detected", () => {
  for (const type of ["unknown", "vpn", "cellular", "offline"] as const) {
    assert.equal(allowLargeTransfers({ type, simInUse: null, online: true }), false);
  }
  for (const type of ["wifi", "ethernet"] as const) {
    assert.equal(allowLargeTransfers({ type, simInUse: null, online: true }), true);
    assert.equal(allowLargeTransfers({ type, simInUse: true, online: true }), false);
    assert.equal(allowLargeTransfers({ type, simInUse: false, online: false }), false);
  }
  assert.equal(largeAttachment(10000), false);
  for (const size of [0, NaN, 2097152, undefined]) assert.equal(largeAttachment(size), true);
});

test("the call camera keeps the same data-saving frame budget in portrait and landscape", () => {
  assert.deepEqual(dataSaverFrame(1920, 1080), { width: 640, height: 360 });
  assert.deepEqual(dataSaverFrame(1080, 1920), { width: 360, height: 640 });
  assert.deepEqual(dataSaverFrame(1024, 768), { width: 480, height: 360 });
  assert.deepEqual(dataSaverFrame(321, 241), { width: 320, height: 240 });
});
