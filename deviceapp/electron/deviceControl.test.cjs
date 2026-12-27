const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDeviceControl, parseControlConfig, createRendererControl } = require("./deviceControl.cjs");
const token = "a".repeat(64);
async function fixture(t, execute) {
  const server = createDeviceControl({ config: { token }, execute });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return async (path, body, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/v1/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
test("configuration is opt-in with a strong separate token", () => {
  assert.equal(parseControlConfig({}), null);
  assert.throws(() => parseControlConfig({ enabled: true, token: "short" }));
  assert.throws(() => parseControlConfig({ enabled: true, token, host: "example.org" }));
  assert.deepEqual(parseControlConfig({ enabled: true, token }), { host: "127.0.0.1", port: 3210, token });
});
test("HTTP authenticates, rejects browser requests and validates the command envelope", async t => {
  let calls = 0;
  const request = await fixture(t, async command => { calls++; return { ok: true, command }; });
  assert.equal((await request("state", undefined, { Authorization: "Bearer wrong" })).status, 401);
  assert.equal((await request("state", undefined, { Origin: "http://evil.example" })).status, 401);
  for (const body of [null, { name: "start_call", arguments: {} }, { name: "stop_radio", arguments: {}, extra: 1 }, { name: "stop_radio", arguments: [] }]) {
    assert.equal((await request("commands", body)).status, 400);
  }
  assert.equal(calls, 0);
  const body = { name: "start_radio", arguments: { station_id: "dlf" } };
  const response = await request("commands", body);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).command, body);
  assert.equal((await request("capabilities")).status, 200);
});
test("HTTP reports unavailable, argument failures and timeouts without claiming success", async t => {
  const request = await fixture(t, async command => {
    if (command.name === "state") throw new Error("offline");
    if (command.name === "capabilities") throw Object.assign(new Error(), { code: "timeout" });
    return { ok: false, error: { code: "invalid_arguments" } };
  });
  assert.equal((await request("state")).status, 503);
  assert.equal((await request("capabilities")).status, 504);
  assert.equal((await request("commands", { name: "stop_radio", arguments: {} })).status, 422);
});
test("renderer requires readiness, correlates acknowledgements, resets on reload and times out", async () => {
  const handlers = new Map();
  let sent;
  const renderer = createRendererControl({
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), removeHandler: name => handlers.delete(name) },
    getWindow: () => ({ isDestroyed: () => false, webContents: { isCrashed: () => false, send: (_channel, command) => { sent = command; } } }),
    assertTrustedRenderer: event => { if (!event.trusted) throw new Error("untrusted"); }, timeoutMs: 20,
  });
  await assert.rejects(renderer.execute({ name: "state" }));
  assert.throws(() => handlers.get("device-control:ready")({}, true));
  handlers.get("device-control:ready")({ trusted: true }, true);
  const first = renderer.execute({ name: "state" });
  handlers.get("device-control:result")({ trusted: true }, "wrong", { ok: false });
  handlers.get("device-control:result")({ trusted: true }, sent.id, { ok: true });
  assert.deepEqual(await first, { ok: true });
  await assert.rejects(renderer.execute({ name: "state" }), error => error.code === "timeout");
  await assert.rejects(renderer.execute({ name: "state" }));
  handlers.get("device-control:ready")({ trusted: true }, true);
  const pending = renderer.execute({ name: "state" });
  renderer.reset();
  await assert.rejects(pending);
  renderer.dispose();
  assert.equal(handlers.size, 0);
});

test("concurrent requests are rejected instead of queued", async t => {
  let complete;
  let started;
  const didStart = new Promise(resolve => { started = resolve; });
  const request = await fixture(t, () => new Promise(resolve => { complete = resolve; started(); }));
  const first = request("commands", { name: "stop_radio", arguments: {} });
  await didStart;
  assert.equal((await request("commands", { name: "stop_radio", arguments: {} })).status, 409);
  complete({ ok: true });
  assert.equal((await first).status, 200);
});

const { createStateStore } = require("./deviceControl.cjs");
const snapshot = {
  app: { id: "photos", label: "Fotos", path: "/menu/photos" },
  activeApplication: { id: "photos", label: "Fotos" },
  audio: { volumePercent: 40, muted: false, radio: { stationId: "dlf", stationName: "DLF", playbackState: "playing" } },
  media: { spotify: { available: false, playbackState: "unavailable", title: null, artist: null }, youtube: { title: null, playbackState: "idle" } },
  brightness: { available: true, percent: 70 },
  activity: { cameraActive: false, callPhase: "idle", assistantActive: false },
};
test("status projects fields, deduplicates, expires and clears personal data", () => {
  let time = 1000;
  const store = createStateStore({ now: () => time, staleAfterMs: 30 });
  const events = [];
  const off = store.subscribe(state => events.push(state));
  store.publish({ ...snapshot, patient: "private", app: { ...snapshot.app, patient: "private" } });
  assert.equal(store.get().app.id, "photos");
  assert.equal(JSON.stringify(store.get()).includes("private"), false);
  store.publish(snapshot);
  assert.equal(events.length, 1);
  time += 31;
  assert.equal(store.get().available, false);
  assert.equal(store.get().audio, undefined);
  store.publish(snapshot);
  assert.equal(events.length, 2);
  store.reset();
  assert.equal(store.get().available, false);
  off();
});
test("relative API actions require an expected screen, absolute commands reject it", async t => {
  const request = await fixture(t, async () => ({ ok: true }));
  assert.equal((await request("commands", { name: "go_back", arguments: {} })).status, 400);
  assert.equal((await request("commands", { name: "go_back", arguments: {}, expectedAppId: "photos" })).status, 200);
  assert.equal((await request("commands", { name: "stop_radio", arguments: {}, expectedAppId: "photos" })).status, 400);
});
test("HTTP snapshot and SSE deliver changes, remain readable during commands, and clear on reset", async t => {
  const stateStore = createStateStore();
  stateStore.publish(snapshot);
  let release;
  let started;
  const didStart = new Promise(resolve => { started = resolve; });
  const server = createDeviceControl({ config: { token }, stateStore, execute: () => new Promise(resolve => { release = resolve; started(); }) });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeEventStreams(); server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  assert.equal((await fetch(url + "events")).status, 401);
  const stream = await fetch(url + "events", { headers });
  const reader = stream.body.getReader();
  assert.match(Buffer.from((await reader.read()).value).toString(), /"id":"photos"/);
  const command = fetch(url + "commands", { method: "POST", headers, body: JSON.stringify({ name: "stop_radio", arguments: {} }) });
  await didStart;
  const response = await fetch(url + "state", { headers });
  assert.equal(response.status, 200);
  stateStore.publish({ ...snapshot, app: { id: "radio", label: "Radio", path: "/menu/radio" } });
  assert.match(Buffer.from((await reader.read()).value).toString(), /"id":"radio"/);
  stateStore.reset();
  assert.match(Buffer.from((await reader.read()).value).toString(), /"available":false/);
  assert.equal((await fetch(url + "state", { headers })).status, 503);
  release({ ok: true });
  await command;
  await reader.cancel();
});
