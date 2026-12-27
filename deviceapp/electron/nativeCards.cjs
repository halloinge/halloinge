const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

// Poll only the ACR122U. Read its UID, never tag content or an NDEF command.
// A missing reader or failed transaction is distinct from an empty reader.
const worker = `
import time
from smartcard.System import readers
from smartcard.Exceptions import NoCardException

def sample():
    devices = [reader for reader in readers() if 'ACR122' in str(reader).upper()]
    if len(devices) != 1:
        return '?'
    connection = devices[0].createConnection()
    try:
        connection.connect()
    except NoCardException:
        return '-'
    try:
        uid, sw1, sw2 = connection.transmit([0xff, 0xca, 0, 0, 0])
        if (sw1, sw2) == (0x90, 0) and len(uid) in (4, 7, 8, 10):
            return bytes(uid).hex().upper()
        return '?'
    finally:
        connection.disconnect()

while True:
    try:
        result = sample()
    except Exception:
        result = '?'
    print(result)
    time.sleep(1 if result == '?' else 0.18)
`;

function createCardReader(send, launch = spawn) {
  let processHandle, retry, watchdog;
  let previous, active;
  let armed = false;
  function reset() {
    previous = undefined;
    armed = false;
    if (active) {
      active = undefined;
      send(null);
    }
  }

  function sample(value) {
    // Require two stable samples and a clear surface before each placement.
    if (value !== "-" && !/^(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{16}|[A-F0-9]{20})$/.test(value)) {
      reset();
      return;
    }
    const stable = value === previous;
    previous = value;
    if (!stable) return;
    if (value === "-") {
      reset();
      armed = true;
    } else if (armed) {
      armed = false;
      active = value;
      send(value);
    } else if (active && value !== active) reset();
  }

  function start() {
    if (processHandle || retry) return;
    const child = launch("/usr/bin/python3", ["-I", "-u", "-c", worker], { stdio: ["ignore", "pipe", "ignore"] });
    processHandle = child;
    function failed() {
      if (processHandle !== child) return;
      stop();
      retry = setTimeout(() => { retry = undefined; start(); }, 5000);
    }
    function heartbeat() {
      clearTimeout(watchdog);
      watchdog = setTimeout(failed, 5000);
    }
    heartbeat();
    child.once("error", failed);
    child.once("close", failed);
    createInterface({ input: child.stdout }).on("line", line => {
      if (processHandle !== child) return;
      heartbeat();
      sample(line);
    });
  }

  function stop() {
    clearTimeout(watchdog);
    clearTimeout(retry);
    retry = undefined;
    const child = processHandle;
    processHandle = undefined;
    child?.kill();
    reset();
  }

  return { start, stop };
}

module.exports = { createCardReader };

// Explicit local setup tool. Never print UIDs in the running kiosk or to a pipe.
if (require.main === module && process.argv[2] === "--check") {
  if (process.platform !== "linux" || !process.stdout.isTTY) {
    throw new Error("Der Kartentest benötigt ein lokales Linux-Terminal.");
  }
  console.info("Den Leser zuerst frei lassen. Danach eine Testkarte auflegen und wieder abnehmen. Strg+C beendet den Test.");
  const reader = createCardReader(uid => console.info(uid ? "Aufgelegt · " + uid : "Abgenommen oder Leser getrennt"));
  process.once("SIGINT", () => reader.stop());
  reader.start();
}
