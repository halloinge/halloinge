/* global __dirname */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { spawnSync } = require("node:child_process");
const { createWifiTransfer } = require("./nativeWifiTransfer.cjs");

const input = { ssid: "Übungsnetz", security: "wpa", passphrase: "nur zum Test" };
async function setup(t, url = "https://device.invalid/kiosk") {
  let link, child, time = 0;
  const calls = [];
  const controller = createWifiTransfer({
    url, connect: value => calls.push(value), now: () => time,
    qr: async value => { link = new URL(value); return "qr-image"; },
    startRadio: name => {
      child = Object.assign(new EventEmitter(), { name, stdout: new PassThrough(), kill() { this.killed = true; } });
      return child;
    },
  });
  t.after(controller.cancel);
  async function begin() {
    if (!controller.start()) return;
    await Promise.resolve();
    assert.equal(link.pathname, "/wifi-transfer.html");
    assert.equal(link.search, "");
    assert.equal(link.hash.split(".")[0], "#" + child.name);
    assert.deepEqual(controller.status(), { state: "starting" });
    child.stdout.write("ready\n");
    assert.deepEqual(controller.status(), { state: "waiting", name: child.name, image: "qr-image" });
    const key = Buffer.from(link.hash.split(".")[1], "base64url");
    const { encodeWifi } = await import("../public/wifi-transfer.mjs");
    const radio = child;
    return {
      radio,
      encode: value => encodeWifi(key, value),
      send: hex => radio.stdout.write(hex + "\n"),
    };
  }
  return { calls, controller, begin, expire: () => { time += 120001; } };
}

async function encodeHex(session, value = input) {
  return Buffer.concat((await session.encode(value)).map(packet => packet.subarray(1))).toString("hex");
}

test("phone packets, BlueZ reassembly and native validation require local confirmation exactly once", async t => {
  const { calls, controller, begin } = await setup(t);
  const session = await begin();
  const frames = await session.encode({ ...input, hidden: true, extra: "ignore" });
  assert.ok(frames.every(frame => frame.length <= 20));
  const result = spawnSync("python3", ["-B", "-c", `
import json, runpy, sys
Frames = runpy.run_path("balena/wifi-transfer.py")["Frames"]
frames = [bytes.fromhex(f) for f in json.load(sys.stdin)]
receiver = Frames()
assert receiver.append("phone", frames[0]) is None
for peer, fragment in [("other", frames[1]), ("phone", frames[2]), ("phone", bytes(21))]:
    try:
        receiver.append(peer, fragment)
    except ValueError:
        continue
    raise AssertionError("invalid packet accepted")
for data in frames:
    message = receiver.append("phone", data)
print(message)
`], { cwd: __dirname, encoding: "utf8", input: JSON.stringify(frames.map(data => Buffer.from(data).toString("hex"))) });
  assert.equal(result.status, 0, result.stderr);
  session.send(result.stdout.trim());
  assert.deepEqual(controller.status(), { state: "received", ssid: input.ssid });
  assert.deepEqual(calls, []);
  controller.confirm();
  assert.throws(controller.confirm);
  assert.deepEqual(calls, [input]);
  assert.equal(session.radio.killed, true);
});

test("old sessions, incomplete messages, invalid passwords and unsupported networks are ignored", async t => {
  const { calls, controller, begin } = await setup(t);
  const first = await begin();
  const previous = await encodeHex(first);
  const session = await begin();
  assert.equal(first.radio.killed, true);
  first.send(previous);
  session.send(previous);
  session.send(previous.slice(2));
  session.send(await encodeHex(session, { ...input, passphrase: "kurz" }));
  session.send(await encodeHex(session, { ...input, security: "none" }));
  session.send(await encodeHex(session, { ...input, ssid: "a".repeat(33) }));
  assert.equal(controller.status().state, "waiting");
  assert.throws(controller.confirm);
  assert.deepEqual(calls, []);
});

test("timeout and cancellation discard received passwords without connecting", async t => {
  const { calls, controller, begin, expire } = await setup(t);
  for (const end of [expire, controller.cancel]) {
    const session = await begin();
    session.send(await encodeHex(session));
    assert.equal(controller.status().state, "received");
    end();
    assert.throws(controller.confirm);
    assert.equal(controller.status().state, "closed");
    assert.equal(session.radio.killed, true);
  }
  assert.deepEqual(calls, []);
});

test("Bluetooth startup failure returns to the manual flow", async t => {
  const { controller, begin } = await setup(t);
  const session = await begin();
  session.radio.emit("close", 1);
  assert.equal(controller.status().state, "closed");
});

test("no handoff using insecure page URLs", async t => {
  const { controller } = await setup(t, "http://device.invalid");
  assert.equal(controller.start(), false);
  assert.equal(controller.status().state, "closed");
});
