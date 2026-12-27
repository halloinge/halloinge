const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough, Writable } = require("node:stream");
const vm = require("node:vm");
const { puckProgram } = require("./puckProgram.cjs");
const {
  createNativeBluetoothController,
  DEFAULT_CONFIG,
  validatePuckConfig,
} = require("./nativeBluetooth.cjs");
const address = "AA:BB:CC:DD:EE:FF";

test("Espruino program detects sustained motion, throttles and removes only its own listeners", () => {
  const Puck = new EventEmitter(),
    NRF = new EventEmitter();
  let time = 100,
    button,
    accel = false;
  const events = [];
  const timers = new Map(), watches = new Map();
  let nextTimer = 0, nextWatch = 0;
  Object.assign(Puck, {
    accelOn: () => {
      accel = true;
    },
    accelOff: () => {
      accel = false;
    },
    getBatteryPercentage: () => 90,
    getTemperature: () => 22,
    light: () => 0.4,
  });
  const other = () => {};
  Puck.on("accel", other);
  const context = {
    Puck,
    NRF,
    global: {},
    Bluetooth: { println: (value) => events.push(JSON.parse(value.slice(5))) },
    process: { env: { VERSION: "2v29" } },
    getTime: () => time,
    setInterval: (fn) => {
      const id = nextTimer++;
      timers.set(id, fn);
      return id;
    },
    clearInterval: (id) => {
      if (!timers.delete(id)) throw new Error("Unknown Interval");
    },
    setWatch: (fn) => {
      button = fn;
      const id = nextWatch++;
      watches.set(id, fn);
      return id;
    },
    clearWatch: (id) => {
      if (!watches.delete(id)) throw new Error(`Unknown Watch ${id}`);
    },
    BTN: 1,
  };
  vm.runInNewContext(
    puckProgram({ ...DEFAULT_CONFIG, buttonEnabled: true }, "token").slice(1),
    context
  );
  assert.equal(accel, true);
  const sample = (gyro) =>
    Puck.emit("accel", {
      acc: { x: 0, y: 0, z: 8192 },
      gyro: { x: 0, y: 0, z: gyro },
    });
  sample(0);
  sample(5000);
  sample(5000); // startup guard
  assert.equal(events.filter((e) => e.kind === "motion").length, 0);
  time += 3;
  sample(5000);
  sample(5000);
  assert.equal(events.filter((e) => e.kind === "motion").length, 1);
  sample(5000);
  sample(5000);
  button();
  assert.equal(
    events.filter((e) => ["motion", "button"].includes(e.kind)).length,
    1
  );
  time += 61;
  button();
  assert.equal(events.at(-1).kind, "button");
  NRF.emit("disconnect");
  assert.equal(accel, false);
  assert.deepEqual(Puck.listeners("accel"), [other]);
  assert.equal(timers.size, 0, "timer ID zero must also be cleared");
  assert.equal(watches.size, 0, "watch ID zero must also be cleared");
  // Espruino reuses IDs. A repeated cleanup must not remove another program's
  // new timer/watch or throw before the next connection can finish its handshake.
  timers.set(0, other);
  watches.set(0, other);
  context.global.omatPuck.stop();
  vm.runInNewContext(puckProgram(DEFAULT_CONFIG, "reconnected").slice(1), context);
  assert.equal(events.filter((e) => e.kind === "ready").length, 2);
  assert.equal(timers.get(0), other);
  assert.equal(watches.get(0), other);
  assert.equal(Puck.listeners("accel").length, 2);
  NRF.emit("disconnect");
  assert.deepEqual(Puck.listeners("accel"), [other]);
  assert.equal(timers.size, 1);
  assert.equal(watches.size, 1);
  assert.doesNotMatch(
    puckProgram(DEFAULT_CONFIG, "token"),
    /\b(?:reset|save)\(/
  );
});

test("reconnect recovers a legacy Puck cleanup with an already removed watch", () => {
  const Puck = new EventEmitter(), NRF = new EventEmitter();
  const oldAccel = () => {}, unrelated = () => {}, events = [];
  const legacy = {
    timer: 0, watch: 1, accel: oldAccel, motion: true,
    stop: () => { throw new Error("Unknown Watch 1"); },
  };
  Puck.on("accel", oldAccel);
  Puck.on("accel", unrelated);
  NRF.on("disconnect", legacy.stop);
  let clearedTimer = false;
  Object.assign(Puck, {
    accelOn: () => {}, accelOff: () => {},
    getBatteryPercentage: () => 100, getTemperature: () => 22, light: () => 0.1,
  });
  const context = {
    Puck, NRF, global: { omatPuck: legacy }, BTN: 1,
    Bluetooth: { println: (line) => events.push(JSON.parse(line.slice(5))) },
    process: { env: { VERSION: "2v29" } }, getTime: () => 100,
    setInterval: () => 2,
    clearInterval: (id) => { assert.equal(id, 0); clearedTimer = true; },
    setWatch: () => 2,
    clearWatch: () => { throw new Error("Unknown Watch 1"); },
  };
  vm.runInNewContext(puckProgram(DEFAULT_CONFIG, "recovered").slice(1), context);
  assert.equal(clearedTimer, true);
  assert.equal(events[0].kind, "ready");
  assert.equal(events[0].token, "recovered");
  assert.equal(Puck.listeners("accel").includes(oldAccel), false);
  assert.equal(Puck.listeners("accel").includes(unrelated), true);
  assert.equal(NRF.listeners("disconnect").includes(legacy.stop), false);
});

test("rejects arbitrary config and out-of-range cooldowns", () => {
  for (const extra of [
    { sensitivity: "evil" },
    { cooldownSeconds: 0 },
    { cooldownSeconds: 601 },
    { cooldownSeconds: NaN },
    { code: "reset()" },
  ])
    assert.throws(() => validatePuckConfig({ ...DEFAULT_CONFIG, ...extra }));
});

test("native controller verifies handshake, isolates test signals and ignores duplicate/foreign notifications", async () => {
  let now = 100_000,
    token,
    seq = 0,
    child;
  const emit = (kind, data = {}, extra = {}) =>
    child.stdout.write(
      JSON.stringify({ kind, data, token, seq: ++seq, ...extra }) + "\n"
    );
  const controller = createNativeBluetoothController({
    platform: "linux",
    now: () => now,
    execFile: async () => ({
      stdout: JSON.stringify({
        available: true,
        powered: true,
        devices: [{ address, name: "Puck.js 1234", kind: "puck" }],
      }),
    }),
    spawn: () => {
      child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new Writable({
        write(chunk, _encoding, done) {
          const source = JSON.parse(chunk.toString()).source;
          const match = /var token=("[^"]+")/.exec(source);
          if (match) {
            token = JSON.parse(match[1]);
            globalThis.queueMicrotask(() =>
              emit("ready", { motion: true, firmware: "2v29" })
            );
          }
          done();
        },
        final(done) {
          child.emit("exit");
          done();
        },
      });
      child.kill = () => child.emit("exit");
      globalThis.queueMicrotask(() =>
        child.stdout.write('{"kind":"transport-ready"}\n')
      );
      return child;
    },
  });
  const signals = [];
  controller.subscribe((signal) => signals.push(signal));
  await controller.command("connect", { address });
  assert.equal((await controller.get()).devices[0].connected, true);
  now += 3000;
  emit("motion", {}, { token: "foreign" });
  assert.equal(signals.length, 0);
  emit("motion");
  emit("motion", {}, { seq: seq - 1 });
  assert.equal(signals.length, 1);
  await controller.command("test", { address });
  now += 1000;
  emit("motion");
  assert.equal(signals.length, 1);
  assert.equal((await controller.get()).devices[0].lastEvent.test, true);
  now += 61_000;
  emit("motion");
  assert.equal(signals.length, 2);
  await controller.command("disconnect", { address });
  assert.equal((await controller.get()).devices[0].connected, false);
  emit("motion");
  assert.equal(signals.length, 2);
  await controller.command("forget", { address });
  assert.equal((await controller.get()).devices.length, 0);
  controller.stop();
});

test("restores saved Pucks but preserves an intentional disconnect across restart", async () => {
  const fs = require("node:fs/promises"),
    os = require("node:os"),
    path = require("node:path");
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-puck-"));
  const storagePath = path.join(directory, "bluetooth.json");
  let spawned = 0;
  const options = {
    platform: "linux",
    storagePath,
    execFile: async () => ({
      stdout: JSON.stringify({
        available: true,
        powered: true,
        devices: [{ address, name: "Puck", kind: "puck" }],
      }),
    }),
    spawn: () => {
      spawned++;
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new Writable({
        write(chunk, _encoding, done) {
          const match = /var token=("[^"]+")/.exec(
            JSON.parse(chunk.toString()).source
          );
          if (match)
            globalThis.queueMicrotask(() =>
              child.stdout.write(
                JSON.stringify({
                  kind: "ready",
                  token: JSON.parse(match[1]),
                  seq: 1,
                  data: { motion: true },
                }) + "\n"
              )
            );
          done();
        },
        final(done) {
          child.emit("exit");
          done();
        },
      });
      child.kill = () => child.emit("exit");
      globalThis.queueMicrotask(() =>
        child.stdout.write('{"kind":"transport-ready"}\n')
      );
      return child;
    },
  };
  await fs.writeFile(
    storagePath,
    JSON.stringify({
      [address]: { name: "Puck", config: DEFAULT_CONFIG, autoConnect: true },
    })
  );
  const first = createNativeBluetoothController(options);
  let second;
  try {
    await first.restore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal((await first.get()).devices[0].connected, true);
    assert.equal(spawned, 1);
    await first.command("disconnect", { address });
    first.stop();
    assert.equal(
      JSON.parse(await fs.readFile(storagePath))[address].autoConnect,
      false
    );
    second = createNativeBluetoothController(options);
    await second.restore();
    assert.equal(spawned, 1);
    assert.equal((await second.get()).devices[0].connected, false);
  } finally {
    first.stop();
    second?.stop();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
