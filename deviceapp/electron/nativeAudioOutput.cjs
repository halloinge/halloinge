const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const BLUETOOTH_ADDRESS = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const AUDIO_SINK_UUID = "0000110b-0000-1000-8000-00805f9b34fb";
const MAX_DEVICES = 40;

function cleanText(value, maxLength = 120) {
  return String(value || "")
    // Device names received from BlueZ must not inject terminal controls.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeBluetoothAddress(value) {
  const address = cleanText(value, 17).toUpperCase();
  if (!BLUETOOTH_ADDRESS.test(address)) {
    throw new Error("Die Bluetooth-Geräteadresse ist ungültig.");
  }
  return address;
}

function stripTerminalControlSequences(value) {
  return String(value || "").replace(
    // eslint-disable-next-line no-control-regex
    /[\u001b\u009b][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g,
    "",
  );
}

function parseBluetoothDeviceList(value) {
  const devices = new Map();
  for (const line of stripTerminalControlSequences(value).split("\n")) {
    const match = /(?:^|\s)Device\s+((?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2})\s+(.+)$/.exec(
      line.trim(),
    );
    if (!match) continue;
    const address = normalizeBluetoothAddress(match[1]);
    devices.set(address, {
      address,
      name: cleanText(match[2]) || address,
    });
    if (devices.size >= MAX_DEVICES) break;
  }
  return [...devices.values()];
}

function parseBluetoothInfo(value, fallback) {
  const fields = new Map();
  const uuids = [];
  for (const line of stripTerminalControlSequences(value).split("\n")) {
    const match = /^\s*([^:]+):\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    const fieldValue = cleanText(match[2], 240);
    if (key === "uuid") uuids.push(fieldValue.toLowerCase());
    else fields.set(key, fieldValue);
  }
  const yes = (key) => fields.get(key)?.toLowerCase() === "yes";
  const icon = (fields.get("icon") || "").toLowerCase();
  const audioCapable =
    uuids.some((uuid) => uuid.includes(AUDIO_SINK_UUID)) ||
    icon.includes("audio") ||
    icon.includes("headset") ||
    icon.includes("headphone");
  return {
    address: fallback.address,
    // BlueZ sometimes uses the MAC address as Alias even when Name is known.
    name: [fields.get("alias"), fields.get("name"), fallback.name]
      .map((name) => cleanText(name))
      .find((name) => name && !/^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(name)) || fallback.address,
    paired: yes("paired") || yes("bonded"),
    trusted: yes("trusted"),
    connected: yes("connected"),
    audioCapable,
  };
}

function parseShortPulseObjects(value) {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter((columns) => columns.length >= 2 && /^\d+$/.test(columns[0]))
    .map(([id, name]) => ({ id, name }));
}

function bluetoothAddressFromPulseName(value) {
  const match = /bluez_(?:output|sink|card)\.((?:[0-9A-Fa-f]{2}_){5}[0-9A-Fa-f]{2})(?:\.|$)/.exec(
    String(value || ""),
  );
  return match ? normalizeBluetoothAddress(match[1].replaceAll("_", ":")) : null;
}

function preferredInternalSink(sinks, storedSink) {
  const internal = sinks.filter(
    (sink) => bluetoothAddressFromPulseName(sink.name) === null,
  );
  if (storedSink && internal.some((sink) => sink.name === storedSink)) {
    return storedSink;
  }
  const score = (name) => {
    if (/analog-stereo|bcm|headphone|speaker/i.test(name)) return 3;
    if (/alsa_output/i.test(name) && !/hdmi/i.test(name)) return 2;
    if (/hdmi|alsa_output/i.test(name)) return 1;
    return 0;
  };
  return internal.sort((left, right) => score(right.name) - score(left.name))[0]
    ?.name;
}

function unavailableState(message) {
  return {
    available: false,
    controller: "unsupported",
    selectedDeviceAddress: null,
    activeDeviceAddress: null,
    devices: [],
    message,
  };
}

function createNativeAudioOutputController(options = {}) {
  const platform = options.platform || process.platform;
  const storagePath = options.storagePath || "";
  const readFile = options.readFile || fs.readFile.bind(fs);
  const writeFile = options.writeFile || fs.writeFile.bind(fs);
  const mkdir = options.mkdir || fs.mkdir.bind(fs);
  const wait = options.wait || ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const run =
    options.run ||
    ((file, args, timeout = 15_000) =>
      execFileAsync(file, args, {
        encoding: "utf8",
        maxBuffer: 1024 * 1024,
        timeout,
        windowsHide: true,
      }));

  let operationQueue = Promise.resolve();
  let rememberedConfiguration = null;

  async function runBluetooth(args, timeout = 15_000, withAgent = false) {
    const seconds = Math.max(1, Math.ceil(timeout / 1000));
    // Some BlueZ versions quit early on AdvertisementMonitor registration.
    // Pair/connect must stay alive for their own reply. --timeout suppresses
    // exit statuses, so validate the actual command result below.
    const scanning = args[0] === "scan" && args[1] === "on";
    const confirmation = args[0] === "pair" ? /Pairing successful/i
      : args[0] === "connect" ? /Connection successful/i : null;
    const result = await run(
      "bluetoothctl",
      [
        ...(withAgent ? ["--agent", "NoInputNoOutput"] : []),
        ...(scanning || confirmation ? ["--timeout", String(seconds)] : []),
        ...args,
      ],
      timeout + 1_000,
    );
    if (confirmation) {
      const output = stripTerminalControlSequences(result.stdout);
      const failure = output.split("\n").find((line) => /^\s*(Failed to (pair|connect):|Device .* not available|No default controller available)/i.test(line));
      if (failure) throw new Error(cleanText(failure, 220));
      if (!confirmation.test(output)) {
        throw new Error(args[0] === "pair"
          ? "Die Bluetooth-Kopplung wurde nicht bestätigt. Bitte den Kopplungsmodus am Lautsprecher einschalten und erneut versuchen."
          : "Die Bluetooth-Verbindung wurde nicht bestätigt. Bitte die Erreichbarkeit des Lautsprechers prüfen.");
      }
    }
    return result;
  }

  async function runPactl(args, timeout = 10_000) {
    return run("pactl", args, timeout);
  }

  async function readConfiguration() {
    if (rememberedConfiguration) return rememberedConfiguration;
    let parsed = {};
    if (storagePath) {
      try {
        parsed = JSON.parse(await readFile(storagePath, "utf8"));
      } catch {
        parsed = {};
      }
    }
    let selectedAddress = null;
    try {
      if (parsed && typeof parsed.selectedAddress === "string") {
        selectedAddress = normalizeBluetoothAddress(parsed.selectedAddress);
      }
    } catch {
      selectedAddress = null;
    }
    rememberedConfiguration = {
      selectedAddress,
      internalSink:
        parsed && typeof parsed.internalSink === "string"
          ? cleanText(parsed.internalSink, 240) || null
          : null,
    };
    return rememberedConfiguration;
  }

  async function writeConfiguration(configuration) {
    rememberedConfiguration = {
      selectedAddress: configuration.selectedAddress || null,
      internalSink: cleanText(configuration.internalSink, 240) || null,
    };
    if (!storagePath) return;
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(
      storagePath,
      `${JSON.stringify(rememberedConfiguration, null, 2)}\n`,
      "utf8",
    );
  }

  async function pulseSinks() {
    const { stdout } = await runPactl(["list", "short", "sinks"]);
    return parseShortPulseObjects(stdout);
  }

  async function pulseDefaultSink() {
    const { stdout } = await runPactl(["get-default-sink"]);
    return cleanText(stdout, 240) || null;
  }

  async function movePlaybackToSink(sinkName) {
    await runPactl(["set-default-sink", sinkName]);
    const { stdout } = await runPactl(["list", "short", "sink-inputs"]).catch(
      () => ({ stdout: "" }),
    );
    const inputs = parseShortPulseObjects(stdout);
    await Promise.all(
      inputs.map((input) =>
        runPactl(["move-sink-input", input.id, sinkName]).catch(() => undefined),
      ),
    );
  }

  async function currentPulseState() {
    const [sinks, defaultSink] = await Promise.all([
      pulseSinks(),
      pulseDefaultSink(),
    ]);
    return {
      sinks,
      defaultSink,
      activeAddress: bluetoothAddressFromPulseName(defaultSink),
    };
  }

  async function bluetoothDevices() {
    const { stdout } = await runBluetooth(["devices"], 8_000);
    const listed = parseBluetoothDeviceList(stdout);
    return Promise.all(
      listed.map(async (device) => {
        try {
          const info = await runBluetooth(["info", device.address], 8_000);
          return parseBluetoothInfo(info.stdout, device);
        } catch {
          return {
            ...device,
            paired: false,
            trusted: false,
            connected: false,
            audioCapable: false,
          };
        }
      }),
    );
  }

  async function get() {
    if (platform !== "linux") {
      return unavailableState(
        "Bluetooth-Audioausgänge werden derzeit auf dem Raspberry Pi unter Linux unterstützt.",
      );
    }
    try {
      await runBluetooth(["show"], 6_000);
      const configuration = await readConfiguration();
      const [devices, pulse] = await Promise.all([
        bluetoothDevices(),
        currentPulseState(),
      ]);
      return {
        available: true,
        controller: "linux-bluez-pulseaudio",
        selectedDeviceAddress: configuration.selectedAddress,
        activeDeviceAddress: pulse.activeAddress,
        devices: devices.map((device) => ({
          ...device,
          active: device.address === pulse.activeAddress,
        })),
      };
    } catch (error) {
      const detail = error instanceof Error ? cleanText(error.message, 200) : "";
      return unavailableState(
        detail ||
          "Bluetooth oder die Audioverwaltung ist auf diesem Gerät nicht erreichbar.",
      );
    }
  }

  async function scanNow() {
    if (platform !== "linux") {
      throw new Error(
        "Die Bluetooth-Suche wird auf diesem Betriebssystem nicht unterstützt.",
      );
    }
    await runBluetooth(["power", "on"], 8_000);
    await runBluetooth(["scan", "on"], 8_000).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!/terminated|timed?\s*out/i.test(message)) throw error;
    });
    return get();
  }

  async function selectInternalOutput() {
    const configuration = await readConfiguration();
    const pulse = await currentPulseState();
    const sinkName = preferredInternalSink(
      pulse.sinks,
      configuration.internalSink,
    );
    if (!sinkName) {
      throw new Error("Die interne Audioausgabe wurde nicht gefunden.");
    }
    await movePlaybackToSink(sinkName);
    await writeConfiguration({
      selectedAddress: null,
      internalSink: sinkName,
    });
  }

  async function waitForBluetoothSink(address) {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const sinks = await pulseSinks();
      const sink = sinks.find(
        (candidate) => bluetoothAddressFromPulseName(candidate.name) === address,
      );
      if (sink) return sink.name;
      if (attempt === 3 || attempt === 8) {
        const { stdout } = await runPactl(["list", "short", "cards"]).catch(
          () => ({ stdout: "" }),
        );
        const card = parseShortPulseObjects(stdout).find(
          (candidate) => bluetoothAddressFromPulseName(candidate.name) === address,
        );
        if (card) {
          // PulseAudio uses underscores; PipeWire's Pulse server uses hyphens.
          for (const profile of ["a2dp_sink", "a2dp-sink"]) {
            try {
              await runPactl(["set-card-profile", card.name, profile]);
              break;
            } catch {
              // Try the other server's spelling, then allow discovery to finish.
            }
          }
        }
      }
      await wait(500);
    }
    throw new Error(
      "Der Lautsprecher konnte nicht als Audioausgabe aktiviert werden. Schalte ihn in den Bluetooth-Kopplungsmodus, trenne gegebenenfalls die Verbindung zu einem anderen Gerät und versuche es erneut.",
    );
  }

  async function selectBluetoothOutput(value) {
    const address = normalizeBluetoothAddress(value);
    const configuration = await readConfiguration();
    const pulseBefore = await currentPulseState();
    const internalSink = preferredInternalSink(
      pulseBefore.sinks,
      configuration.internalSink ||
        (pulseBefore.activeAddress === null ? pulseBefore.defaultSink : null),
    );
    await runBluetooth(["power", "on"], 8_000);

    let deviceInfo = null;
    try {
      const info = await runBluetooth(["info", address], 8_000);
      deviceInfo = parseBluetoothInfo(info.stdout, {
        address,
        name: address,
      });
    } catch {
      // Pairing below returns the actionable error for an unknown device.
    }
    if (!deviceInfo?.paired) {
      await runBluetooth(["pair", address], 30_000, true);
      const info = await runBluetooth(["info", address], 8_000);
      deviceInfo = parseBluetoothInfo(info.stdout, {
        address,
        name: address,
      });
    }
    if (!deviceInfo?.trusted) {
      await runBluetooth(["trust", address], 10_000);
    }
    if (!deviceInfo?.connected) {
      await runBluetooth(["connect", address], 20_000);
    }

    try {
      const sinkName = await waitForBluetoothSink(address);
      await movePlaybackToSink(sinkName);
    } catch (error) {
      if (!deviceInfo?.connected) {
        await runBluetooth(["disconnect", address], 10_000).catch(() => undefined);
      }
      throw error;
    }
    // A failed attempt must not replace the last working output on restart.
    await writeConfiguration({ selectedAddress: address, internalSink });
    return get();
  }

  async function select(target) {
    if (platform !== "linux") {
      throw new Error(
        "Bluetooth-Audioausgänge werden auf diesem Betriebssystem nicht unterstützt.",
      );
    }
    if (target === "internal") {
      await selectInternalOutput();
      return get();
    }
    return selectBluetoothOutput(target);
  }

  async function disconnectNow(value) {
    const address = normalizeBluetoothAddress(value);
    const configuration = await readConfiguration();
    const pulse = await currentPulseState().catch(() => null);
    if (
      configuration.selectedAddress === address ||
      pulse?.activeAddress === address
    ) {
      await selectInternalOutput();
    }
    await runBluetooth(["disconnect", address], 12_000).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!/not connected|successful/i.test(message)) throw error;
    });
    return get();
  }

  function serialized(operation) {
    const result = operationQueue.then(operation, operation);
    operationQueue = result.catch(() => undefined);
    return result;
  }

  async function restore() {
    const configuration = await readConfiguration();
    if (!configuration.selectedAddress) return get();
    return serialized(() => selectBluetoothOutput(configuration.selectedAddress));
  }

  return {
    get,
    scan: () => serialized(scanNow),
    select: (target) => serialized(() => select(target)),
    disconnect: (address) => serialized(() => disconnectNow(address)),
    restore,
  };
}

module.exports = {
  bluetoothAddressFromPulseName,
  createNativeAudioOutputController,
  normalizeBluetoothAddress,
  parseBluetoothDeviceList,
  parseBluetoothInfo,
  parseShortPulseObjects,
  preferredInternalSink,
};
