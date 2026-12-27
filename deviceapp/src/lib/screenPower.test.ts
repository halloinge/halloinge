import assert from "node:assert/strict";
import test from "node:test";
import { createScreenPowerController } from "./screenPower";

const native = { available: true, mode: "suspend" as const, screenOffAvailable: true, touchWakeAvailable: true, screenOff: false };

test("browser fallback blanks and wakes without suspending or changing other settings", async () => {
  const control = createScreenPowerController(undefined, () => {});
  await control.setOff(true);
  assert.equal(control.getState().off, true);
  await control.setOff(false);
  assert.deepEqual(control.getState(), { off: false, busy: false, error: null });
});

test("wake queued during native blanking wins over the late off acknowledgement", async () => {
  let finishOff: (() => void) | undefined;
  const calls: boolean[] = [];
  const control = createScreenPowerController({ get: async () => native, setScreenOff: async off => {
    calls.push(off);
    if (off) await new Promise<void>(resolve => { finishOff = resolve; });
    return { ...native, screenOff: off };
  } }, () => {});
  const off = control.setOff(true);
  while (!finishOff) await new Promise(resolve => setImmediate(resolve));
  const on = control.setOff(false);
  finishOff();
  await Promise.all([off, on]);
  assert.deepEqual(calls, [true, false]);
  assert.equal(control.getState().off, false);
});

test("touch wake reported by the helper removes the browser wake surface", async () => {
  let screenOff = false;
  const control = createScreenPowerController({ get: async () => ({ ...native, screenOff }), setScreenOff: async off => {
    screenOff = off; return { ...native, screenOff };
  } }, () => {});
  await control.setOff(true);
  screenOff = false; // Native touch gesture was consumed by the helper.
  await control.sync();
  assert.equal(control.getState().off, false);
  screenOff = true; // Physical power button also gets a browser input shield.
  await control.sync();
  assert.equal(control.getState().off, true);
  await control.dispose();
  assert.equal(screenOff, false);
});

test("older helpers use fallback instead of requesting an unsupported command", async () => {
  let calls = 0;
  const control = createScreenPowerController({ get: async () => ({ ...native, touchWakeAvailable: false }),
    setScreenOff: async () => { calls++; return native; } }, () => {});
  await control.setOff(true);
  assert.equal(control.getState().off, true);
  assert.equal(calls, 0);
});

test("failed off command attempts recovery and exposes a retryable error", async () => {
  const calls: boolean[] = [];
  const control = createScreenPowerController({ get: async () => native, setScreenOff: async off => {
    calls.push(off);
    if (off) throw new Error("timeout");
    return native;
  } }, () => {});
  await control.setOff(true);
  assert.deepEqual(calls, [true, false]);
  assert.equal(control.getState().off, false);
  assert.ok(control.getState().error);
});
