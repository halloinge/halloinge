const test = require("node:test");
const assert = require("node:assert/strict");
const { createBalenaSupervisor } = require("./balenaSupervisor.cjs");
const env = { BALENA_SUPERVISOR_ADDRESS: "http://127.0.0.1:48484", BALENA_SUPERVISOR_API_KEY: "test-secret", BALENA_APP_ID: "1234567" };
test("supervisor power and restart use exact endpoints, own app id, and respect update locks", async () => {
  const calls = [];
  const supervisor = createBalenaSupervisor({ env, fetch: async (url, options) => { calls.push({ url, options }); return { ok: true }; } });
  for (const action of ["shutdown", "reboot", "restart"]) await supervisor.act(action);
  assert.deepEqual(calls.map(c => c.url.pathname), ["/v1/shutdown", "/v1/reboot", "/v1/restart"]);
  assert.deepEqual(calls.map(c => JSON.parse(c.options.body)), [{}, {}, { appId: 1234567 }]);
  for (const call of calls) {
    assert.equal(call.url.searchParams.get("apikey"), "test-secret");
    assert.equal(call.options.redirect, "error");
    assert.equal(call.options.method, "POST");
  }
  await assert.rejects(supervisor.act("__proto__"), /Unbekannte/);
});
test("missing credentials or app id do not fall back to shutting down the container host", async () => {
  const supervisor = createBalenaSupervisor({ env: {}, fetch: () => { assert.fail("must not call"); } });
  assert.deepEqual(supervisor.capabilities, { power: false, restart: false });
  await assert.rejects(supervisor.act("shutdown"), /nicht verfügbar/);
  const noId = createBalenaSupervisor({ env: { ...env, BALENA_APP_ID: "" } });
  await assert.rejects(noId.act("restart"), /nicht verfügbar/);
});
test("supervisor network failures never expose URLs or API keys", async () => {
  const supervisor = createBalenaSupervisor({ env, fetch: async url => { throw new Error(`Failure ${url}`); } });
  await assert.rejects(supervisor.act("reboot"), error => !error.message.includes("test-secret") && /nicht bestätigt/.test(error.message));
});
