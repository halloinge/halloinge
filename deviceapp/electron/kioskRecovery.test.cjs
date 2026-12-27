const assert = require("node:assert/strict");
const test = require("node:test");
const { createKioskLoader } = require("./kioskRecovery.cjs");

test("offline boot loads bundled setup and failed probes preserve entered credentials", async () => {
  const calls = [];
  let current = "";
  let available = false;
  const window = {
    isDestroyed: () => false,
    webContents: { getURL: () => current, stop() {} },
    loadURL: async (url) => {
      calls.push(url);
      if (!available) throw new Error("offline");
      current = url;
    },
    loadFile: async (file) => { calls.push(file); current = `file://${file}`; },
  };
  const loader = createKioskLoader({
    window, url: "https://omat.wirewire.de/", recoveryFile: "/app/recovery/index.html",
    fetchUrl: async () => { if (!available) throw new Error("offline"); return { ok: true }; },
  });
  try {
    assert.equal(await loader.load(), false);
    assert.deepEqual(calls, ["https://omat.wirewire.de/", "/app/recovery/index.html"]);
    assert.equal(await loader.retry(), false);
    assert.equal(calls.length, 2);
    available = true;
    assert.equal(await loader.retry(), true);
    assert.equal(current, "https://omat.wirewire.de/");
  } finally { loader.stop(); }
});

test("Wi-Fi interaction holds automatic navigation, including an in-flight probe; explicit OMAT opening works", async () => {
  const calls = [];
  let finishProbe;
  const window = {
    isDestroyed: () => false,
    webContents: { getURL: () => "file:///app/recovery/index.html", stop() {} },
    loadURL: async url => { calls.push(url); },
  };
  const loader = createKioskLoader({ window, url: "https://omat.wirewire.de", recoveryFile: "/app/recovery/index.html",
    fetchUrl: () => new Promise(resolve => { finishProbe = resolve; }),
  });
  try {
    const pending = loader.retry(false);
    loader.holdRecovery(true);
    finishProbe({ ok: true });
    assert.equal(await pending, false);
    assert.equal(await loader.retry(false), false);
    assert.equal(calls.length, 0);
    const manual = loader.retry();
    finishProbe({ ok: true });
    assert.equal(await manual, true);
    assert.equal(calls.length, 1);
  } finally { loader.stop(); }
});
