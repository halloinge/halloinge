const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setInterval, clearInterval } = require("node:timers");
const { createNativePowerController } = require("./nativePower.cjs");

test("power mode persists locally, validates input and rejects stale helpers", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-power-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const controller = createNativePowerController({ enabled: true, directory, runtime: directory });
  assert.equal((await controller.get()).available, false);
  await assert.rejects(controller.setMode("screen-off"), /nicht erreichbar/);
  const state = { updatedAt: Date.now(), available: true, screenOffAvailable: true, screenOff: false };
  const status = path.join(directory, "power-state.json");
  await fs.writeFile(status, JSON.stringify(state));
  assert.equal((await controller.get()).mode, "suspend");
  assert.equal((await controller.setMode("screen-off")).mode, "screen-off");
  const restored = createNativePowerController({ enabled: true, directory, runtime: directory });
  assert.equal((await restored.get()).mode, "screen-off");
  await assert.rejects(controller.setMode("../../shutdown"), /Ungültige/);
  await fs.writeFile(status, JSON.stringify({ ...state, updatedAt: Date.now() - 20_000 }));
  await assert.rejects(controller.setMode("suspend"), /nicht erreichbar/);
});

test("unsupported platforms and backlights cannot enable screen-only mode", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-power-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const state = { updatedAt: Date.now(), available: true, screenOffAvailable: false };
  await fs.writeFile(path.join(directory, "power-state.json"), JSON.stringify(state));
  const controller = createNativePowerController({ enabled: true, directory, runtime: directory });
  await assert.rejects(controller.setMode("screen-off"), /nicht separat/);
  assert.equal((await controller.setMode("suspend")).mode, "suspend");
  const disabled = createNativePowerController({ enabled: false, directory, runtime: directory });
  await assert.rejects(disabled.setMode("suspend"), /nicht erreichbar/);
});

test("display commands wait for acknowledgement, serialize off/on, and never change the button mode", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-display-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const status = path.join(directory, "power-state.json");
  const command = path.join(directory, "display-command.json");
  const state = { updatedAt: Date.now(), available: true, screenOffAvailable: true, touchWakeAvailable: true, screenOff: false };
  await fs.writeFile(status, JSON.stringify(state));
  const calls = [];
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const request = JSON.parse(await fs.readFile(command, "utf8"));
      await fs.rm(command);
      calls.push(request.off);
      await fs.writeFile(`${status}.tmp`, JSON.stringify({ ...state, screenOff: request.off, updatedAt: Date.now(), displayCommand: { id: request.id, ok: true } }));
      await fs.rename(`${status}.tmp`, status);
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    finally { busy = false; }
  }, 5);
  t.after(() => clearInterval(timer));
  const controller = createNativePowerController({ enabled: true, directory, runtime: directory });
  const [off, on] = await Promise.all([controller.setScreenOff(true), controller.setScreenOff(false)]);
  assert.equal(off.screenOff, true);
  assert.equal(on.screenOff, false);
  assert.equal(on.mode, "suspend");
  assert.deepEqual(calls, [true, false]);
  await assert.rejects(controller.setScreenOff("suspend"), /Ungültiger/);
  await assert.rejects(fs.access(path.join(directory, "power-settings.json")));
});

test("timed-out display commands are removed and old helpers are rejected", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-display-timeout-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const state = { updatedAt: Date.now(), available: true, screenOffAvailable: true, touchWakeAvailable: true, screenOff: false };
  await fs.writeFile(path.join(directory, "power-state.json"), JSON.stringify(state));
  const controller = createNativePowerController({ enabled: true, directory, runtime: directory, commandTimeout: 100 });
  await assert.rejects(controller.setScreenOff(true), /antwortet nicht/);
  await assert.rejects(fs.access(path.join(directory, "display-command.json")));
  await fs.writeFile(path.join(directory, "power-state.json"), JSON.stringify({ ...state, touchWakeAvailable: false }));
  await assert.rejects(controller.setScreenOff(true), /nicht verfügbar/);
});
