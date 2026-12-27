const { execFile, spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");

const execute = promisify(execFile);
const CEC = "/usr/bin/cec-ctl";
const TV_ARGUMENT = "--omat-tv";

async function runCec(args) {
  const { stdout } = await execute(CEC, args, { timeout: 3500, maxBuffer: 65536 });
  if (/Tx, (?!OK)|Transmit failed/i.test(stdout)) {
    throw new Error("CEC transmission failed");
  }
  return stdout;
}

function watchCec(args, onLine) {
  const child = spawn(CEC, [...args, "--wait-for-msgs"], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  child.on("error", () => console.warn("TV remote unavailable"));
  const lines = createInterface({ input: child.stdout });
  lines.on("line", onLine);
  return () => { lines.close(); child.kill(); };
}

// Use the hex dump, independent of the labels and language in v4l-utils.
function frames(output) {
  return Array.from(output.matchAll(/^\s*Raw:((?: 0x[\da-f]{2}){2,16})/gim),
    match => match[1].trim().split(" ").map(Number));
}

function sourceAddress([, , hi, lo]) {
  if (lo === undefined || (hi === 255 && lo === 255)) return null;
  return [hi >> 4, hi & 15, lo >> 4, lo & 15].map(n => n.toString(16)).join(".");
}

function createNativeTvController({
  env = process.env, platform = process.platform, run = runCec, watch = watchCec,
  onKey = () => {}, pause = delay, log = console.warn,
} = {}) {
  const mode = env.KIOSK_TV_MODE;
  const adapter = env.KIOSK_TV_ADAPTER ?? "0";
  const enabled = platform === "linux" && env.BALENA_KIOSK === "1" &&
    ["switch", "wake"].includes(mode) && /^[0-9]$/.test(adapter);
  const args = ["--device", "/dev/cec" + adapter, "--show-raw"];
  const cec = (...options) => run([...args, ...options]);
  const tv = (...options) => cec("--to", "0", ...options);
  let requested = false;
  let pending = Promise.resolve();
  let session;

  function listen(current) {
    let held;
    let lastPress = 0;
    return watch(args, line => {
      if (current !== session || !requested || current.overridden) return;
      for (const frame of frames(line)) {
        const [header, opcode, code] = frame;
        // A different source announced itself or the TV selected another port.
        if ([0x80, 0x81, 0x82, 0x86].includes(opcode) && (header & 15) === 15) {
          // Routing Change includes both the old and new addresses.
          const next = sourceAddress(opcode === 0x80 ? frame.slice(2) : frame);
          if (next && next !== current.own) current.overridden = true;
        }
        if (header === 0x0f && opcode === 0x36) current.overridden = true;
        // Only accept direct key messages from the TV (logical address 0).
        if (header !== current.logical) continue;
        if (opcode === 0x45) held = undefined;
        if (opcode !== 0x44) continue;
        const key = { 0: "Enter", 3: "ArrowLeft", 4: "ArrowRight", 13: "Escape" }[code];
        const now = Date.now();
        if (key && (held !== key || now - lastPress > 800)) onKey(key);
        held = key;
        lastPress = now;
      }
    });
  }

  async function begin() {
    if (!requested || session) return;
    const info = await cec("--playback", "--no-rc-passthrough",
      "--to", "0", "--give-device-power-status");
    const own = info.match(/Physical Address\s*:\s*([a-f\d](?:\.[a-f\d]){3})\s*$/im)?.[1].toLowerCase();
    // CEC 2.0 TVs may broadcast their power state. In that case the
    // destination of the reply is not the logical address of the Pi.
    const [destination, , power] = frames(info).find(([header, op]) =>
      [4, 8, 11, 15].includes(header) && op === 0x90) ?? [];
    const logical = destination === 15
      ? Number(info.match(/Transmit from .*\((4|8|11) to 0\)/)?.[1]) : destination;
    if (!own || own === "f.f.f.f" || own === "0.0.0.0" || ![0, 1].includes(power)) {
      log("TV skipped: no HDMI address or stable power status");
      return;
    }
    const wake = power === 1;
    if (!requested || (wake && mode !== "wake")) return;
    const previous = wake ? null : sourceAddress(frames(await cec("--request-active-source"))
      .find(([header, op]) => op === 0x82 && (header & 15) === 15) ?? []);
    if (!requested) return;
    session = { own, previous, wake, logical, overridden: false };
    if (wake) {
      await tv("--image-view-on");
      await pause(1200);
    }
    if (!requested) return;
    if (previous !== own) await cec("--active-source", "phys-addr=" + own);
    session.stop = listen(session);
  }

  async function end() {
    if (!session) return;
    const { stop, own, previous, wake, overridden } = session;
    session = undefined;
    stop?.();
    if (overridden || previous === own) return;
    if (wake) await tv("--standby");
    else if (previous && previous !== "0.0.0.0") await cec("--set-stream-path", "phys-addr=" + previous);
    else await tv("--inactive-source", "phys-addr=" + own);
  }

  function setCallActive(active) {
    if (typeof active !== "boolean") throw new TypeError("Expected boolean call state");
    if (!enabled || requested === active) return pending;
    requested = active;
    pending = pending.then(active ? begin : end).catch(async () => {
      log("TV switching failed. Check HDMI-CEC and the selected adapter.");
      await end().catch(() => log("Could not restore the TV"));
    });
    return pending;
  }

  return { enabled, setCallActive, get active() { return Boolean(session); } };
}

module.exports = { createNativeTvController, TV_ARGUMENT };

if (require.main === module && process.argv[2] === "--test") {
  const tv = createNativeTvController({ onKey: key => console.log("TV:", key) });
  async function testTv() {
    if (!tv.enabled) throw new Error("Enable KIOSK_TV_MODE=switch or wake on the Balena kiosk first.");
    await tv.setCallActive(true);
    if (!tv.active) throw new Error("No TV session. Check the adapter, power state and CEC settings.");
    console.log("Test the remote now. Restoring the TV in 15 seconds.");
    await delay(15000);
  }
  const finish = () => tv.setCallActive(false).then(() => process.exit(process.exitCode ?? 0));
  process.once("SIGINT", finish);
  process.once("SIGTERM", finish);
  testTv().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(finish);
}
