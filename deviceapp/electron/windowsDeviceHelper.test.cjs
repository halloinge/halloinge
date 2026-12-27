const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { EventEmitter } = require("node:events");
const { createWindowsDeviceHelper } = require("./windowsDeviceHelper.cjs");

function fakeChildProcess() {
  const child = new EventEmitter();
  child.exitCode = null;
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    child.exitCode = 0;
  };
  return child;
}

test("does not start the Windows helper on other platforms", () => {
  let spawned = false;
  const helper = createWindowsDeviceHelper({
    platform: "linux",
    spawnProcess: () => {
      spawned = true;
    },
  });

  assert.equal(helper.start(), false);
  assert.equal(spawned, false);
});

test("starts the packaged helper hidden and stops it with the app", () => {
  const calls = [];
  const child = fakeChildProcess();
  const helper = createWindowsDeviceHelper({
    platform: "win32",
    packaged: true,
    resourcesPath: path.join("C:", "AvatarMediKi", "resources"),
    allowedOrigin: "https://omat.wirewire.de",
    fileExists: () => true,
    spawnProcess: (file, args, options) => {
      calls.push({ file, args, options });
      return child;
    },
  });

  assert.equal(helper.start(), true);
  assert.equal(helper.start(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].file, "powershell.exe");
  assert.deepEqual(calls[0].args.slice(-4), [
    "-File",
    path.join(
      "C:",
      "AvatarMediKi",
      "resources",
      "helpers",
      "OMAT-Wifi-Helper.ps1"
    ),
    "-AllowedOrigin",
    "https://omat.wirewire.de",
  ]);
  assert.equal(calls[0].options.windowsHide, true);

  helper.stop();
  assert.equal(child.killed, true);
});

test("refuses an insecure renderer origin", () => {
  const helper = createWindowsDeviceHelper({
    platform: "win32",
    packaged: true,
    resourcesPath: "resources",
    allowedOrigin: "http://example.test",
    fileExists: () => true,
  });

  assert.throws(() => helper.start(), /sichere HTTPS-App-Adresse/);
});

test("proxies only allowlisted Wi-Fi requests with the app origin", async () => {
  const child = fakeChildProcess();
  const requests = [];
  const helper = createWindowsDeviceHelper({
    platform: "win32",
    packaged: true,
    resourcesPath: "resources",
    allowedOrigin: "https://omat.wirewire.de",
    fileExists: () => true,
    spawnProcess: () => child,
    requestFetch: async (url, init) => {
      requests.push({ url, init });
      return {
        ok: true,
        json: async () => ({ networks: [{ ssid: "Praxis" }] }),
      };
    },
  });

  const payload = await helper.request("/networks");

  assert.equal(payload.networks[0].ssid, "Praxis");
  assert.equal(requests[0].url, "http://127.0.0.1:17837/v1/networks");
  assert.equal(requests[0].init.headers.Origin, "https://omat.wirewire.de");
  await assert.rejects(() => helper.request("/brightness"), /nicht erlaubt/);
  helper.stop();
});

test("does not retry a rejected Wi-Fi connection", async () => {
  const child = fakeChildProcess();
  let requests = 0;
  const helper = createWindowsDeviceHelper({
    platform: "win32",
    packaged: true,
    resourcesPath: "resources",
    allowedOrigin: "https://omat.wirewire.de",
    fileExists: () => true,
    spawnProcess: () => child,
    requestFetch: async () => {
      requests += 1;
      return {
        ok: false,
        json: async () => ({ message: "Das WLAN-Passwort ist falsch." }),
      };
    },
  });

  await assert.rejects(
    () =>
      helper.request("/connect", {
        method: "POST",
        body: JSON.stringify({ ssid: "Praxis", passphrase: "wrong" }),
      }),
    /WLAN-Passwort ist falsch/
  );
  assert.equal(requests, 1);
  helper.stop();
});
