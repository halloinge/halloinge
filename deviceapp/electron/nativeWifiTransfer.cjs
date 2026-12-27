/* global __dirname */
const { spawn, execFile } = require("node:child_process");
const { randomBytes, createDecipheriv } = require("node:crypto");
const { createInterface } = require("node:readline");
const { join } = require("node:path");
const { validateInput } = require("./nativeWifi.cjs");

// Only ciphertext crosses the radio link. The short-lived key is shown in
// person, in the fragment of a QR URL, never in the subprocess arguments.
function renderQr(value) {
  return new Promise((resolve, reject) => {
    const child = execFile("qrencode", ["-o", "-", "-s", "6", "-l", "M"],
      { encoding: "buffer", timeout: 5000, maxBuffer: 128 * 1024 },
      (error, png) => error ? reject(error) : resolve("data:image/png;base64," + png.toString("base64")));
    child.stdin.on("error", reject);
    child.stdin.end(value);
  });
}

function receive(key, hex) {
  if (!/^(?:[0-9a-f]{2}){29,320}$/.test(hex)) throw new Error();
  const data = Buffer.from(hex, "hex");
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]);
  try {
    const { ssid, passphrase, security } = JSON.parse(plain.toString());
    if (!["wpa", "wpa3"].includes(security) || typeof ssid !== "string" ||
        typeof passphrase !== "string" || Buffer.byteLength(passphrase) > 64 ||
        /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(ssid) || /[\r\n]/.test(passphrase)) throw new Error();
    return validateInput({ ssid, passphrase, security });
  } finally { plain.fill(0); }
}

function createWifiTransfer({ url, connect, qr = renderQr, startRadio = name =>
  spawn("python3", [join(__dirname, "balena", "wifi-transfer.py"), name], { stdio: ["ignore", "pipe", "ignore"] }),
  now = Date.now }) {
  let session;
  function cancel() {
    const old = session;
    session = undefined;
    if (!old) return;
    clearTimeout(old.timeout);
    old.key.fill(0);
    old.credentials = null;
    old.image = "";
    old.child.kill();
  }
  function current() {
    if (session && now() >= session.until) cancel();
    return session;
  }
  function start() {
    cancel();
    const page = new URL("/wifi-transfer.html", url);
    if (page.protocol !== "https:" || page.username || page.password) return false;
    const name = "Inge" + randomBytes(2).toString("hex").toUpperCase();
    const child = startRadio(name);
    const active = { name, child, key: randomBytes(32), until: now() + 120000, ready: false,
      timeout: setTimeout(cancel, 120000), image: "", credentials: null };
    session = active;
    const fail = () => { if (session === active && !active.credentials) cancel(); };
    child.once("error", fail);
    child.once("close", fail);
    createInterface({ input: child.stdout }).on("line", line => {
      if (current() !== active || active.credentials) return;
      if (line === "ready") { active.ready = true; return; }
      if (!active.ready || !active.image) return;
      try { active.credentials = receive(active.key, line); }
      catch { return; }
      active.image = "";
      active.key.fill(0);
      // Allow BlueZ to acknowledge the final write before disconnecting.
      setTimeout(() => child.kill(), 500).unref();
    });
    page.hash = name + "." + active.key.toString("base64url");
    void qr(page.href).then(image => { if (session === active) active.image = image; }).catch(fail);
    return true;
  }
  function status() {
    const active = current();
    if (!active) return { state: "closed" };
    if (active.credentials) return { state: "received", ssid: active.credentials.ssid };
    if (!active.ready || !active.image) return { state: "starting" };
    return { state: "waiting", name: active.name, image: active.image };
  }
  function confirm() {
    const credentials = current()?.credentials;
    if (!credentials) throw new Error("Bitte starte die Übertragung erneut.");
    cancel();
    return connect(credentials);
  }
  return { start, status, confirm, cancel };
}

module.exports = { createWifiTransfer };
