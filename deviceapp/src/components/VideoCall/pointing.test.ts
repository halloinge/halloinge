import test from "node:test";
import assert from "node:assert/strict";
import { readSharedPoint } from "./pointing";

test("points require an active call, shared tab and valid coordinates", () => {
  const point = { type: "remote-control.point", x: 0.1, y: 1 };
  assert.deepEqual(readSharedPoint(point, true, true), { x: 0.1, y: 1 });
  assert.equal(readSharedPoint(point, false, true), null);
  assert.equal(readSharedPoint(point, true, false), null);
  for (const x of [NaN, Infinity, -1, 1.1, "0.5"]) {
    assert.equal(readSharedPoint({ ...point, x }, true, true), null);
  }
  assert.equal(readSharedPoint({ ...point, type: "remote-control.click" }, true, true), null);
});
