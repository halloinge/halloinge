import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("home server resolves keys per call, prefers its environment and limits IPC to overrides", async t => {
  const directory = mkdtempSync(join(tmpdir(), "keys-"));
  const variables = {
    OMAT_PROVIDER_SOCKET_DIR: directory,
    OPENAI_API_KEY: "",
    OPENWEATHERMAP_API_KEY: "weather-override",
  };
  for (const [name, value] of Object.entries(variables)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  const { config } = await import("../config.js");
  const { providerKey, startProviderSocket } = await import("./provider-keys.js");
  let key = "test-key";
  const api = createServer((_req, res) => res.end(key)).listen(join(directory, "api.sock"));
  const device = startProviderSocket()!;
  t.after(() => {
    api.close();
    device.close();
    rmSync(directory, { recursive: true, force: true });
  });
  await Promise.all([once(api, "listening"), once(device, "listening")]);
  assert.equal(await providerKey("openai"), key);
  key = "replaced-key";
  assert.equal(await providerKey("openai"), key);
  assert.equal(await providerKey("openweathermap"), "weather-override");
  const read = (path: string) => new Promise(resolve => {
    get({ socketPath: join(directory, "device.sock"), path, agent: false }, res => {
      let value = "";
      res.on("data", chunk => { value += chunk; });
      res.on("end", () => resolve([res.statusCode, value]));
    });
  });
  assert.deepEqual(await read("/openai"), [200, ""]);
  assert.deepEqual(await read("/openweathermap"), [200, "weather-override"]);
  assert.deepEqual(await read("/OIDC_CLIENT_SECRET"), [404, ""]);
  assert.ok(!JSON.stringify(config.runtimePublic).includes("weather-override"));
  await new Promise(resolve => api.close(resolve));
  assert.equal(await providerKey("openai"), "");
  assert.equal(await providerKey("openweathermap"), "weather-override");
});
