const assert = require("node:assert/strict");
const test = require("node:test");
const { parseWifiQr } = require("./recovery/wifiQr.mjs");

test("reads WIFI codes regardless of field order and preserves escaped credentials", () => {
  assert.deepEqual(parseWifiQr('WIFI:P:p\\;a\\:ss\\\\word\\"!;H:true;S: Büro\\;West ;T:WPA;;'), {
    ssid: " Büro;West ", security: "wpa", passphrase: 'p;a:ss\\word"!', identity: "", hidden: true,
  });
});
test("handles open, WPA3, OWE and PEAP codes without leaking irrelevant passwords", () => {
  assert.equal(parseWifiQr("WIFI:S:Guest;;").security, "none");
  assert.equal(parseWifiQr("WIFI:T:nopass;S:Guest;P:stale;;").passphrase, "");
  assert.equal(parseWifiQr("WIFI:T:OWE;S:Guest;;").security, "owe");
  assert.equal(parseWifiQr("WIFI:T:SAE;S:Home;P:secret12;;").security, "wpa3");
  assert.equal(parseWifiQr("WIFI:T:WPA2-EAP;S:Clinic;E:PEAP;PH2:MSCHAPV2;I:user;P:secret;;").identity, "user");
});
test("rejects URLs, ambiguous or invalid SSIDs and unsupported enterprise methods", () => {
  for (const value of ["https://example.org", "javascript:alert(1)", "WIFI:S:;", "WIFI:S:One;S:Two;;",
    `WIFI:S:${"ä".repeat(17)};;`, "WIFI:S:bad\0;;", "WIFI:T:DPP;S:Home;;",
    "WIFI:T:WPA2-EAP;S:Clinic;E:TLS;;", "WIFI:T:WPA2-EAP;S:Clinic;A:anonymous;;"]) {
    assert.throws(() => parseWifiQr(value));
  }
});
test("bundled QR decoder reads a real generated Wi-Fi image", async () => {
  const jsQR = require("jsqr");
  const { payload, modules } = require("./test-fixtures/wifi-qr.json");
  const scale = 6; const size = (modules.length + 8) * scale;
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < modules.length; y++) for (let x = 0; x < modules.length; x++) {
    if (modules[y][x] !== "1") continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + 4) * scale + dy) * size + (x + 4) * scale + dx) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
    }
  }
  const result = jsQR(rgba, size, size);
  assert.equal(result.data, payload);
  assert.equal(parseWifiQr(result.data).passphrase, "symbols;\\123");
});

function scannerHarness(getUserMedia, decode) {
  const { createQrScanner } = require("./recovery/qrScanner.mjs");
  const results = []; const messages = []; let scheduled = null; let stopped = 0;
  const track = { stop() { stopped++; }, getSettings: () => ({}), addEventListener() {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const video = { readyState: 3, videoWidth: 50, videoHeight: 50, play: async () => {}, pause() {}, srcObject: null };
  const scanner = createQrScanner({ video, cameraSelect: { replaceChildren() {} },
    mediaDevices: { getUserMedia: constraints => { assert.equal(constraints.audio, false); return getUserMedia(stream); }, enumerateDevices: async () => [] },
    decode, onResult: value => results.push(value), onMessage: message => messages.push(message),
    createCanvas: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: [], width: 50, height: 50 }) }) }),
    schedule: callback => { scheduled = callback; return 1; }, cancel: () => { scheduled = null; },
  });
  return { scanner, results, messages, video, stopped: () => stopped, scheduled: () => scheduled };
}

test("scanner stops the camera immediately after a valid Wi-Fi code", async () => {
  const h = scannerHarness(async stream => stream, () => ({ data: "WIFI:S:Guest;;" }));
  await h.scanner.start();
  assert.equal(h.results[0].ssid, "Guest");
  assert.equal(h.stopped(), 1);
  assert.equal(h.video.srcObject, null);
  assert.equal(h.scheduled(), null);
});
test("scanner releases a camera that finishes opening after cancellation", async () => {
  let grant;
  const h = scannerHarness(stream => new Promise(resolve => { grant = () => resolve(stream); }), () => null);
  const pending = h.scanner.start();
  h.scanner.stop();
  grant(); await pending;
  assert.equal(h.stopped(), 1);
  assert.equal(h.results.length, 0);
  assert.equal(h.video.srcObject, null);
});
test("non-Wi-Fi QR codes remain in scanner without navigating or exposing the payload", async () => {
  const h = scannerHarness(async stream => stream, () => ({ data: "https://secret.example/credential" }));
  await h.scanner.start();
  assert.equal(h.results.length, 0);
  assert.ok(h.scheduled());
  assert.match(h.messages.at(-1), /kein WLAN-QR-Code/);
  assert.doesNotMatch(h.messages.join(" "), /secret.example/);
  h.scanner.stop(); assert.equal(h.stopped(), 1);
});
