import assert from "node:assert/strict";
import test from "node:test";
import { createAppAutoUpdate, UPDATE_IDLE_MS, UPDATE_POLL_MS } from "./appAutoUpdate";
import { hasAppUpdateBlocker, registerAppUpdateBlocker } from "./appUpdateBlockers";

function fixture() {
  const state = { now: 0, safe: true, value: { buildId: "release-b" } as unknown,
    fail: false, pageMatches: true, reserve: true, reloads: 0, requests: 0 };
  const monitor = createAppAutoUpdate({
    buildId: "release-a", now: () => state.now, isSafe: () => state.safe,
    fetchVersion: async () => {
      state.requests++;
      if (state.fail) throw new Error("offline");
      return state.value;
    },
    verifyPage: async () => state.pageMatches,
    reserveReload: () => state.reserve,
    reload: () => { state.reloads++; },
  });
  return { state, monitor };
}

test("detects a deployment that predates the first poll, waits for idle and reloads once", async () => {
  const { state, monitor } = fixture();
  await monitor.check();
  state.now = UPDATE_POLL_MS;
  await monitor.check();
  assert.equal(state.reloads, 0);
  state.now = UPDATE_IDLE_MS;
  await monitor.check();
  await monitor.check();
  assert.equal(state.reloads, 1);
});

test("protected work and new input restart the quiet period", async () => {
  const { state, monitor } = fixture();
  await monitor.check();
  state.now = UPDATE_IDLE_MS;
  state.safe = false; // e.g. incoming call or medication recording
  monitor.sample();
  await monitor.check();
  state.safe = true;
  state.now += UPDATE_IDLE_MS - 1;
  await monitor.check();
  assert.equal(state.reloads, 0);
  monitor.activity(); // touch, hardware controller or keyboard
  state.now += UPDATE_IDLE_MS - 1;
  await monitor.check();
  assert.equal(state.reloads, 0);
  state.now++;
  await monitor.check();
  assert.equal(state.reloads, 1);
});

test("unchanged, invalid, failed and changing deployments do not trigger reloads", async () => {
  const { state, monitor } = fixture();
  for (const value of [{ buildId: "release-a" }, null, {}, { buildId: "" }, "<html>", { buildId: "release-b" }, { buildId: "release-c" }]) {
    state.now += UPDATE_IDLE_MS;
    state.value = value;
    await monitor.check();
    assert.equal(state.reloads, 0);
  }
  state.fail = true;
  await monitor.check();
  state.fail = false;
  state.now += UPDATE_IDLE_MS;
  await monitor.check();
  assert.equal(state.reloads, 0, "failure requires fresh confirmation");
  state.now += UPDATE_POLL_MS;
  await monitor.check();
  assert.equal(state.reloads, 1);
});

test("a rollback is an update too, but its HTML must match and cooldown must allow it", async () => {
  const { state, monitor } = fixture();
  state.value = { buildId: "release-older" };
  await monitor.check();
  state.now = UPDATE_IDLE_MS;
  state.pageMatches = false;
  await monitor.check();
  assert.equal(state.reloads, 0);
  state.pageMatches = true;
  state.reserve = false;
  await monitor.check();
  assert.equal(state.reloads, 0);
  state.reserve = true;
  await monitor.check();
  assert.equal(state.reloads, 1);
});

test("rechecks activity after the final asynchronous page verification", async () => {
  let now = 0;
  let safe = true;
  let reloads = 0;
  const monitor = createAppAutoUpdate({
    buildId: "release-a", now: () => now, isSafe: () => safe,
    fetchVersion: async () => ({ buildId: "release-b" }),
    verifyPage: async () => { safe = false; return true; },
    reserveReload: () => true, reload: () => { reloads++; },
  });
  await monitor.check();
  now = UPDATE_IDLE_MS;
  await monitor.check();
  assert.equal(reloads, 0);
});

test("overlapping polls and unmounts cannot cause a late reload", async () => {
  let resolve!: (value: unknown) => void;
  let requests = 0;
  let reloads = 0;
  const monitor = createAppAutoUpdate({
    buildId: "release-a", now: () => UPDATE_IDLE_MS, isSafe: () => true,
    fetchVersion: () => { requests++; return new Promise(done => { resolve = done; }); },
    verifyPage: async () => true, reserveReload: () => true,
    reload: () => { reloads++; },
  });
  const pending = monitor.check();
  await monitor.check();
  assert.equal(requests, 1);
  monitor.stop();
  resolve({ buildId: "release-b" });
  await pending;
  await monitor.check();
  assert.equal(requests, 1);
  assert.equal(reloads, 0);
});

test("in-memory work blocks updates independently of React rendering, with cleanup", () => {
  let recording = true;
  const release = registerAppUpdateBlocker(() => recording);
  const releaseUpload = registerAppUpdateBlocker(() => true);
  try {
    assert.equal(hasAppUpdateBlocker(), true);
    recording = false;
    assert.equal(hasAppUpdateBlocker(), true);
    releaseUpload();
    assert.equal(hasAppUpdateBlocker(), false);
  } finally {
    release();
    releaseUpload();
  }
  assert.equal(hasAppUpdateBlocker(), false);
});
