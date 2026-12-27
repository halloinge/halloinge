const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);

// FU0E is the digital microphone boost verified on the RT714. FU0C controls
// a different path and must not be offered as a second equivalent control.
function isMicrophoneBoost(name) {
  return (
    /^rt7(?:14|15) FU0E Boost$/.test(name) ||
    /^(?:Internal |Front |Rear |Headset )?(?:Mic|Microphone) Boost(?: Volume)?$/.test(
      name
    )
  );
}

function parseBoost(text) {
  const range =
    /type=INTEGER,access=rw[^\n]*values=(\d+),min=(\d+),max=(\d+)/.exec(text);
  const scale = /dBscale-min=(-?[\d.]+)dB,step=([\d.]+)dB,mute=0/.exec(text);
  const values = /: values=([\d,]+)/.exec(text)?.[1].split(",").map(Number);
  if (!range || !scale || !values) return null;
  const [count, min, max] = range.slice(1).map(Number);
  const [baseDb, stepDb] = scale.slice(1).map(Number);
  if (
    count < 1 ||
    count > 32 ||
    values.length !== count ||
    min !== 0 ||
    max > 100 ||
    baseDb !== 0 ||
    stepDb <= 0 ||
    !Number.isFinite(stepDb) ||
    values.some((v) => v < min || v > max)
  )
    return null;
  const optionsDb = Array.from(
    { length: max + 1 },
    (_, value) => value * stepDb
  ).filter((db) => db <= 30);
  if (optionsDb.length < 2) return null;
  return {
    values,
    stepDb,
    optionsDb,
    currentDb: values.every((v) => v === values[0]) ? values[0] * stepDb : null,
  };
}

function createNativeAudioInputController(options = {}) {
  const platform = options.platform || process.platform;
  const storagePath = options.storagePath;
  const io = options.fs || fs;
  const run =
    options.run ||
    ((file, args) =>
      execFileAsync(file, args, {
        timeout: 5000,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, LC_ALL: "C" },
      }));
  let queue = Promise.resolve();
  const serialize = (task) => {
    const next = queue.then(task);
    queue = next.catch(() => {});
    return next;
  };

  async function discover() {
    if (platform !== "linux") return [];
    const cards = String(await io.readFile("/proc/asound/cards", "utf8"));
    const found = [];
    for (const card of cards.matchAll(
      /^\s*(\d+)\s+\[([^\]]+)\]:\s*([^\n]+)/gm
    )) {
      const cardIndex = card[1],
        cardId = card[2].trim();
      const { stdout } = await run("amixer", ["-c", cardIndex, "controls"]);
      for (const control of stdout.matchAll(
        /numid=(\d+),iface=MIXER,name='([^']+)'/g
      )) {
        const name = control[2];
        if (!isMicrophoneBoost(name)) continue;
        const detail = await run("amixer", [
          "-c",
          cardIndex,
          "cget",
          `numid=${control[1]}`,
        ]);
        const boost = parseBoost(detail.stdout);
        if (!boost) continue;
        found.push({
          ...boost,
          cardIndex,
          numid: control[1],
          name,
          id: `${encodeURIComponent(cardId)}:${encodeURIComponent(name)}`,
          label: /^rt7/.test(name)
            ? "Interne SoundWire-Mikrofone"
            : `${name
                .replace(/ Boost(?: Volume)?$/, "")
                .replace(/Microphone|Mic/, "Mikrofon")} – ${card[3].trim()}`,
        });
      }
    }
    return found;
  }
  const state = (controls) => ({
    supported: controls.length > 0,
    controls: controls.map(({ id, label, currentDb, optionsDb }) => ({
      id,
      label,
      currentDb,
      optionsDb,
    })),
    message: controls.length
      ? null
      : "Dieses Gerät bietet hier keine steuerbare Hardwareverstärkung.",
  });
  async function get() {
    try {
      return state(await discover());
    } catch {
      return {
        ...state([]),
        message: "Die Hardwareverstärkung konnte nicht gelesen werden.",
      };
    }
  }
  async function readPreferences() {
    if (!storagePath) return {};
    let text;
    try {
      text = await io.readFile(storagePath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return {};
      throw error;
    }
    const value = JSON.parse(text);
    if (
      value?.version !== 1 ||
      !value.boosts ||
      typeof value.boosts !== "object" ||
      Array.isArray(value.boosts)
    )
      throw new Error("Gespeicherte Mikrofoneinstellungen sind ungültig.");
    return value.boosts;
  }
  async function writeValues(control, values) {
    await run("amixer", [
      "-c",
      control.cardIndex,
      "cset",
      `numid=${control.numid}`,
      values.join(","),
    ]);
  }
  async function apply(control, db) {
    if (typeof db !== "number" || !control.optionsDb.includes(db))
      throw new Error("Diese Verstärkung wird vom Mikrofon nicht unterstützt.");
    await writeValues(
      control,
      control.values.map(() => db / control.stepDb)
    );
    const verified = parseBoost(
      (
        await run("amixer", [
          "-c",
          control.cardIndex,
          "cget",
          `numid=${control.numid}`,
        ])
      ).stdout
    );
    if (verified?.currentDb !== db)
      throw new Error("Das Mikrofon hat die Verstärkung nicht übernommen.");
  }
  function setBoost(input) {
    return serialize(async () => {
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).length !== 2 ||
        typeof input.id !== "string" ||
        !Object.hasOwn(input, "db")
      )
        throw new Error("Ungültige Mikrofoneinstellung.");
      const control = (await discover()).find((c) => c.id === input.id);
      if (!control)
        throw new Error("Dieses Mikrofon ist nicht mehr verfügbar.");
      if (typeof input.db !== "number" || !control.optionsDb.includes(input.db))
        throw new Error(
          "Diese Verstärkung wird vom Mikrofon nicht unterstützt."
        );
      const preferences = await readPreferences();
      try {
        await apply(control, input.db);
        if (storagePath) {
          await io.mkdir(path.dirname(storagePath), { recursive: true });
          await io.writeFile(
            `${storagePath}.tmp`,
            JSON.stringify({
              version: 1,
              boosts: { ...preferences, [control.id]: input.db },
            }),
            { mode: 0o600 }
          );
          await io.rename(`${storagePath}.tmp`, storagePath);
        }
      } catch (error) {
        try {
          await writeValues(control, control.values);
        } catch {
          throw new Error(
            "Verstärkung konnte nicht gespeichert oder zurückgesetzt werden. Bitte prüfe den aktuellen Wert."
          );
        }
        throw error;
      }
      return state(await discover());
    });
  }
  function restore() {
    return serialize(async () => {
      if (platform !== "linux") return;
      const preferences = await readPreferences();
      if (!Object.keys(preferences).length) return;
      for (const control of await discover()) {
        const db = preferences[control.id];
        if (!control.optionsDb.includes(db)) continue;
        try {
          await apply(control, db);
        } catch (error) {
          await writeValues(control, control.values);
          throw error;
        }
      }
    });
  }
  return { get, setBoost, restore };
}

module.exports = {
  createNativeAudioInputController,
  parseBoost,
  isMicrophoneBoost,
};
