import assert from "node:assert/strict";
import test from "node:test";
import { syncPowerButtonMode } from "./syncPowerButtonMode";
const state = { available: true, mode: "suspend" as const, screenOff: false, screenOffAvailable: true };
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

test("applies a remote mode and retries after helper restart", async () => {
  let reads = 0;
  const modes: string[] = [];
  const stop = syncPowerButtonMode("screen-off", {
    get: async () => { if (++reads === 1) throw new Error("restarting"); return { ...state, mode: modes.length ? "screen-off" : "suspend" }; },
    setMode: async mode => { modes.push(mode); return { ...state, mode }; },
  }, 1);
  try { await tick(); assert.deepEqual(modes, ["screen-off"]); } finally { stop(); }
});

test("does not change unmanaged or unsupported devices", async () => {
  let writes = 0;
  const power = { get: async () => ({ ...state, screenOffAvailable: false }), setMode: async () => { writes++; return state; } };
  const stop = syncPowerButtonMode("screen-off", power, 1);
  const unmanaged = syncPowerButtonMode(undefined, power, 1);
  try { await tick(); assert.equal(writes, 0); } finally { stop(); unmanaged(); }
});

test("cancels an old preference before a pending status read completes", async () => {
  let writes = 0;
  let resolve!: (value: typeof state) => void;
  const stop = syncPowerButtonMode("screen-off", {
    get: () => new Promise(done => { resolve = done; }),
    setMode: async () => { writes++; return state; },
  }, 1);
  stop(); resolve(state); await tick(); assert.equal(writes, 0);
});
