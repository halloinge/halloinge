/* global __dirname */
const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomUUID } = require("node:crypto");
const { puckProgram } = require("./puckProgram.cjs");

const DEFAULT_CONFIG = Object.freeze({
  motionEnabled: true,
  buttonEnabled: false,
  sensitivity: "medium",
  cooldownSeconds: 60,
});
function address(value) {
  if (
    typeof value !== "string" ||
    !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(value)
  )
    throw new Error("Ungültige Bluetooth-Adresse.");
  return value.toUpperCase();
}
function config(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !Object.hasOwn(DEFAULT_CONFIG, k)) ||
    typeof value.motionEnabled !== "boolean" ||
    typeof value.buttonEnabled !== "boolean" ||
    !["low", "medium", "high"].includes(value.sensitivity) ||
    !Number.isInteger(value.cooldownSeconds) ||
    value.cooldownSeconds < 10 ||
    value.cooldownSeconds > 600
  ) {
    throw new Error("Ungültige Puck-Einstellungen.");
  }
  return {
    motionEnabled: value.motionEnabled,
    buttonEnabled: value.buttonEnabled,
    sensitivity: value.sensitivity,
    cooldownSeconds: value.cooldownSeconds,
  };
}

function createNativeBluetoothController(options = {}) {
  const platform = options.platform || process.platform;
  const exec = options.execFile || promisify(execFile);
  const spawnWorker = options.spawn || spawn;
  const now = options.now || Date.now;
  const helper =
    options.helperPath || path.join(__dirname, "balena", "puck-bluetooth.py");
  const storage = options.storagePath;
  let saved = {};
  let initialized;
  let cache = {
    available: platform === "linux",
    powered: false,
    devices: [],
    message:
      platform === "linux"
        ? null
        : "Bluetooth-Zubehör wird auf Linux-Geräten unterstützt.",
  };
  let lastRefresh = -Infinity;
  let refreshPending;
  let chain = Promise.resolve();
  let closed = false;
  const workers = new Map();
  const statuses = new Map();
  const listeners = new Set();
  const retries = new Map();
  const initialize = () =>
    (initialized ||= (async () => {
      if (!storage) return;
      try {
        const data = JSON.parse(await fs.readFile(storage, "utf8"));
        for (const [key, item] of Object.entries(data).slice(0, 8)) {
          try {
            saved[address(key)] = {
              name: String(item.name || "Puck.js").slice(0, 120),
              config: config(item.config),
              autoConnect: item.autoConnect === true,
            };
          } catch {
            /* Ignore invalid saved entries. */
          }
        }
      } catch (error) {
        if (error.code !== "ENOENT")
          cache.message =
            "Gespeicherte Bluetooth-Geräte konnten nicht geladen werden.";
      }
    })());
  const persist = async () => {
    if (!storage) return;
    await fs.mkdir(path.dirname(storage), { recursive: true });
    await fs.writeFile(`${storage}.tmp`, JSON.stringify(saved), {
      mode: 0o600,
    });
    await fs.rename(`${storage}.tmp`, storage);
  };
  const get = async () => {
    await initialize();
    const devices = new Map(cache.devices.map((d) => [d.address, d]));
    for (const [key, item] of Object.entries(saved))
      devices.set(key, {
        ...devices.get(key),
        address: key,
        name: item.name,
        kind: "puck",
        remembered: true,
        config: item.config,
        connected: false,
        ...statuses.get(key),
      });
    return { ...cache, devices: [...devices.values()] };
  };
  const run = async (mode, key) => {
    if (platform !== "linux") throw new Error(cache.message);
    const { stdout } = await exec(
      "/usr/bin/python3",
      [helper, mode, ...(key ? [key] : [])],
      { timeout: 20_000, maxBuffer: 128 * 1024 }
    );
    const result = JSON.parse(stdout.trim());
    if (result.kind === "transport-error") throw new Error(result.message);
    return result;
  };
  const refresh = async (scan = false) => {
    await initialize();
    lastRefresh = now();
    try {
      cache = { ...(await run(scan ? "scan" : "list")), message: null };
    } catch (error) {
      cache = {
        ...cache,
        available: false,
        message: error.message || "Bluetooth ist nicht erreichbar.",
      };
      if (scan) throw new Error(cache.message);
    }
    return get();
  };
  const stop = async (key) => {
    clearTimeout(retries.get(key));
    retries.delete(key);
    const worker = workers.get(key);
    workers.delete(key);
    if (worker) {
      worker.stopping = true;
      worker.child.stdin.end();
      await Promise.race([
        worker.exited,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
      if (!worker.didExit) worker.child.kill("SIGTERM");
    }
    statuses.set(key, { ...statuses.get(key), connected: false });
  };
  const connect = async (key) => {
    if (workers.has(key)) {
      if (statuses.get(key)?.connected) return;
      return workers.get(key).ready;
    }
    clearTimeout(retries.get(key));
    retries.delete(key);
    const item = saved[key];
    const token = randomUUID();
    const child = spawnWorker("/usr/bin/python3", [helper, "connect", key], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const worker = {
      child,
      stopping: false,
      didExit: false,
      sequence: 0,
      lastEvent: -Infinity,
      startedAt: now(),
      token,
    };
    worker.exited = new Promise((resolve) => {
      worker.resolveExit = resolve;
    });
    statuses.set(key, {
      ...statuses.get(key),
      connected: false,
      message: "Verbindung wird hergestellt…",
    });
    let resolveReady, rejectReady;
    worker.ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    workers.set(key, worker);
    const timeout = setTimeout(() => {
      worker.failure =
        "Puck.js antwortet nicht. Batterie und Reichweite prüfen.";
      rejectReady(new Error(worker.failure));
      child.kill();
    }, 45_000);
    const send = (source) => {
      if (!child.stdin.destroyed)
        child.stdin.write(JSON.stringify({ source }) + "\n");
    };
    worker.send = send;
    child.stdin.on("error", () => {});
    child.stderr.on("data", () => {});
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      if (buffer.length > 32768) {
        buffer = "";
        return;
      }
      while (buffer.includes("\n")) {
        const end = buffer.indexOf("\n"),
          line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (workers.get(key) !== worker || worker.stopping) continue;
        if (event.kind === "transport-ready") {
          send(puckProgram(item.config, token));
          continue;
        }
        if (event.kind === "transport-error") {
          worker.failure = String(event.message).slice(0, 240);
          statuses.set(key, {
            connected: false,
            message: String(event.message).slice(0, 240),
          });
          rejectReady(new Error(event.message));
          continue;
        }
        if (event.token === token && event.kind === "error") {
          worker.failure = event.message;
          rejectReady(new Error(event.message || "Kein Puck.js erkannt."));
          child.kill();
          continue;
        }
        if (
          event.token !== token ||
          !Number.isSafeInteger(event.seq) ||
          event.seq <= worker.sequence
        )
          continue;
        worker.sequence = event.seq;
        const state = statuses.get(key) || {};
        if (event.kind === "ready") {
          clearTimeout(timeout);
          statuses.set(key, {
            ...state,
            connected: true,
            motionAvailable: event.data?.motion === true,
            firmware: String(event.data?.firmware || "").slice(0, 30),
            message: null,
          });
          resolveReady();
        } else if (event.kind === "telemetry" && state.connected) {
          const telemetry = {};
          for (const [field, min, max] of [
            ["battery", 0, 100],
            ["temperature", -50, 100],
            ["light", 0, 1],
          ]) {
            const v = event.data?.[field];
            if (
              typeof v === "number" &&
              Number.isFinite(v) &&
              v >= min &&
              v <= max
            )
              telemetry[field] = v;
          }
          statuses.set(key, {
            ...state,
            telemetry,
            sampledAt: new Date(now()).toISOString(),
          });
        } else if (
          ["motion", "button"].includes(event.kind) &&
          state.connected &&
          now() - worker.startedAt >= 2000
        ) {
          const enabled =
            event.kind === "motion"
              ? item.config.motionEnabled && state.motionAvailable
              : item.config.buttonEnabled;
          const test = Date.parse(state.testingUntil || "") > now();
          if (
            (enabled || test) &&
            now() - worker.lastEvent < item.config.cooldownSeconds * 1000
          )
            continue;
          if (enabled || test) worker.lastEvent = now();
          const signal = {
            id: `${token}:${event.seq}`,
            address: key,
            kind: event.kind,
            at: new Date(now()).toISOString(),
            test,
          };
          statuses.set(key, { ...state, lastEvent: signal });
          if (enabled && !test)
            for (const listener of listeners) listener(signal);
        }
      }
    });
    const exited = (error) => {
      if (worker.didExit) return;
      worker.didExit = true;
      worker.resolveExit();
      clearTimeout(timeout);
      rejectReady(error || new Error("Puck.js wurde getrennt."));
      if (workers.get(key) !== worker) return;
      workers.delete(key);
      statuses.set(key, {
        ...statuses.get(key),
        connected: false,
        message:
          worker.failure ||
          error?.message ||
          (saved[key]?.autoConnect
            ? "Nicht verbunden. Automatische Wiederverbindung…"
            : "Nicht verbunden."),
      });
      if (!closed && !worker.stopping && saved[key]?.autoConnect)
        retries.set(
          key,
          setTimeout(() => {
            void connect(key).catch(() => {});
          }, 15_000)
        );
    };
    child.on("error", exited);
    child.on("exit", () => exited());
    return worker.ready;
  };
  const command = (action, input = {}) => {
    const task = chain.then(async () => {
      await initialize();
      if (action === "scan") return refresh(true);
      if (platform !== "linux") throw new Error(cache.message);
      const key = address(input.address);
      if (action === "connect") {
        await refresh();
        const found = cache.devices.find((d) => d.address === key);
        if (!saved[key] && found?.kind !== "puck")
          throw new Error("Bitte einen gefundenen Puck.js auswählen.");
        if (!saved[key] && Object.keys(saved).length >= 8)
          throw new Error("Maximal acht Pucks können gespeichert werden.");
        saved[key] ||= {
          name: found.name,
          config: { ...DEFAULT_CONFIG },
          autoConnect: false,
        };
        await connect(key);
        saved[key].autoConnect = true;
        await persist();
      } else if (action === "disconnect" || action === "forget") {
        if (!saved[key]) throw new Error("Kein gespeicherter Puck.js.");
        saved[key].autoConnect = false;
        await persist();
        await stop(key);
        if (action === "forget") {
          // A failed OS removal must remain visible and retryable.
          await run("forget", key);
          delete saved[key];
          statuses.delete(key);
          cache.devices = cache.devices.filter((d) => d.address !== key);
        }
        await persist();
      } else if (action === "configure") {
        const next = config(input.config);
        if (!saved[key]) throw new Error("Puck.js zuerst verbinden.");
        const previous = saved[key].config;
        await stop(key);
        saved[key].config = next;
        try {
          await connect(key);
          saved[key].autoConnect = true;
          await persist();
        } catch (error) {
          saved[key].config = previous;
          await stop(key);
          if (saved[key].autoConnect) void connect(key).catch(() => {});
          throw error;
        }
      } else if (action === "identify" || action === "test") {
        const worker = workers.get(key);
        if (!worker || !statuses.get(key)?.connected)
          throw new Error("Puck.js ist nicht verbunden.");
        if (action === "test") {
          statuses.set(key, {
            ...statuses.get(key),
            testingUntil: new Date(now() + 60_000).toISOString(),
            lastEvent: null,
          });
          worker.lastEvent = -Infinity;
          worker.send(
            `\x10if(global.omatPuck)global.omatPuck.last=getTime()-${saved[key].config.cooldownSeconds};\n`
          );
        }
        worker.send(
          "\x10digitalPulse(LED3,1,[150,150,150]);if(global.omatPuck)global.omatPuck.sample();\n"
        );
      } else throw new Error("Unbekannter Bluetooth-Befehl.");
      return get();
    });
    chain = task.catch(() => {});
    return task;
  };
  return {
    get: () => {
      if (now() - lastRefresh < 15_000) return get();
      if (!refreshPending)
        refreshPending = refresh().finally(() => {
          refreshPending = null;
        });
      return refreshPending;
    },
    refresh,
    command,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    restore: async () => {
      await refresh();
      if (platform === "linux")
        for (const [key, value] of Object.entries(saved))
          if (value.autoConnect) void connect(key).catch(() => {});
    },
    stop: () => {
      closed = true;
      for (const timer of retries.values()) clearTimeout(timer);
      retries.clear();
      for (const key of workers.keys()) void stop(key);
    },
  };
}
module.exports = {
  createNativeBluetoothController,
  validatePuckConfig: config,
  DEFAULT_CONFIG,
};
