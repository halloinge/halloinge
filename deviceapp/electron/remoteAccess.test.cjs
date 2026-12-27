const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const test = require("node:test");
const { startRemoteDesktop } = require("./remoteDesktop.cjs");
const { configureRemoteDebugging } = require("./remoteDebug.cjs");

function desktop(env) {
  const processes = [];
  const messages = [];
  const service = startRemoteDesktop({
    env, log: (message) => messages.push(message),
    spawnProcess(command, args, options) {
      const child = new EventEmitter();
      child.killed = false;
      child.kill = () => {
        child.killed = true;
        process.nextTick(() => child.emit("close", 0));
      };
      processes.push({ command, args, options, child });
      return child;
    },
  });
  return { service, processes, messages };
}

test("desktop remains closed unless explicitly enabled on Balena with a valid password", async () => {
  for (const env of [
    {}, { BALENA_KIOSK: "1" },
    { KIOSK_REMOTE_MODE: "control", KIOSK_REMOTE_PASSWORD: "test1234" },
    { BALENA_KIOSK: "1", KIOSK_REMOTE_MODE: "invalid", KIOSK_REMOTE_PASSWORD: "test1234" },
    ...["invalid", "view", "control"].flatMap((mode) =>
      ["", "short", "too-long-password", "test\n123", "ä2345678", "test 123"].map((password) => ({
        BALENA_KIOSK: "1", KIOSK_REMOTE_MODE: mode, KIOSK_REMOTE_PASSWORD: password,
      }))),
  ]) {
    const { service, processes } = desktop(env);
    assert.equal(processes.length, 0);
    await service.done;
  }
});

for (const mode of ["view", "control"]) {
  test(`${mode} mode restricts listeners, password propagation and clipboard; shutdown cleans up`, async () => {
    const { service, processes, messages } = desktop({
      BALENA_KIOSK: "1", KIOSK_REMOTE_MODE: mode,
      KIOSK_REMOTE_PASSWORD: "test1234", DISPLAY: ":7", XAUTHORITY: "/tmp/test-xauthority",
    });
    try {
      const [vnc, web] = processes;
      assert.equal(processes.length, 2);
      assert.equal(vnc.args[vnc.args.indexOf("-display") + 1], ":7");
      assert.equal(vnc.options.env.XAUTHORITY, "/tmp/test-xauthority");
      assert.equal(vnc.args.includes("-viewonly"), mode === "view");
      assert.ok(vnc.args.includes("-nosel"));
      assert.ok(vnc.args.includes("-no6"));
      assert.equal(vnc.args[vnc.args.indexOf("-rfbportv6") + 1], "0");
      assert.equal(vnc.args[vnc.args.indexOf("-listen") + 1], "127.0.0.1");
      assert.deepEqual(web.args.slice(-2), ["127.0.0.1:6080", "127.0.0.1:5900"]);
      const passwordFile = vnc.args[vnc.args.indexOf("-passwdfile") + 1];
      assert.equal(fs.statSync(passwordFile).mode & 0o777, 0o600);
      assert.equal(fs.readFileSync(passwordFile, "utf8"), "test1234\n");
      for (const child of processes) {
        assert.equal(child.options.env.KIOSK_REMOTE_PASSWORD, undefined);
        assert.equal(child.args.join(" ").includes("test1234"), false);
      }
      assert.equal(messages.join(" ").includes("test1234"), false);
      service.stop();
      await service.done;
      assert.ok(processes.every(({ child }) => child.killed));
      assert.equal(fs.existsSync(passwordFile), false);
    } finally {
      service.stop();
      await service.done;
    }
  });
}

test("a missing or failed remote service stops its peer and removes the password", async () => {
  for (const event of ["error", "close"]) {
    const { service, processes } = desktop({
      BALENA_KIOSK: "1", KIOSK_REMOTE_MODE: "view", KIOSK_REMOTE_PASSWORD: "test1234",
    });
    const [vnc, web] = processes;
    const passwordFile = vnc.args[vnc.args.indexOf("-passwdfile") + 1];
    vnc.child.emit(event, event === "error" ? new Error("ENOENT") : 1);
    await service.done;
    assert.equal(web.child.killed, true);
    assert.equal(fs.existsSync(passwordFile), false);
  }
});

function debug(env, fail = false) {
  const switches = [];
  const inspectors = [];
  configureRemoteDebugging({ commandLine: { appendSwitch: (...args) => switches.push(args) } }, {
    env, log() {},
    openInspector(...args) {
      if (fail) throw new Error("Port in use");
      inspectors.push(args);
    },
  });
  return { switches, inspectors };
}

test("debuggers default off, bind to loopback, reject invalid/conflicting ports and do not block startup", () => {
  assert.deepEqual(debug({}), { switches: [], inspectors: [] });
  const enabled = debug({ BALENA_KIOSK: "1", CHROMIUM_DEBUG_PORT: "9222", ELECTRON_DEBUG_PORT: "9229" });
  assert.deepEqual(enabled.switches, [["remote-debugging-address", "127.0.0.1"], ["remote-debugging-port", "9222"]]);
  assert.deepEqual(enabled.inspectors, [[9229, "127.0.0.1"]]);
  for (const port of ["0", "80", "3007", "5900", "6080", "65536", "9222abc", "0.0.0.0:9222", "1e4"]) {
    assert.deepEqual(debug({ BALENA_KIOSK: "1", CHROMIUM_DEBUG_PORT: port, ELECTRON_DEBUG_PORT: port }), { switches: [], inspectors: [] });
  }
  assert.deepEqual(debug({ ELECTRON_DEBUG_PORT: "9229" }).inspectors, []);
  assert.deepEqual(debug({ BALENA_KIOSK: "1", CHROMIUM_DEBUG_PORT: "9222", ELECTRON_DEBUG_PORT: "9222" }).inspectors, []);
  assert.doesNotThrow(() => debug({ BALENA_KIOSK: "1", ELECTRON_DEBUG_PORT: "9229" }, true));
});
