const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createNativeAudioInputController,
  parseBoost,
} = require("./nativeAudioInput.cjs");

function fixture() {
  let values = Array(8).fill(0),
    numid = "24",
    present = true,
    stored = null,
    temp = null;
  let failSave = false,
    ignoreWrite = false;
  const writes = [];
  const detail = () =>
    `; type=INTEGER,access=rw---R--,values=8,min=0,max=3,step=0\n : values=${values.join(
      ","
    )}\n | dBscale-min=0.00dB,step=10.00dB,mute=0`;
  const options = {
    platform: "linux",
    storagePath: "/data/audio-input.json",
    fs: {
      readFile: async (name) => {
        if (name === "/proc/asound/cards")
          return " 0 [sofsoundwire ]: sof-soundwire\n";
        if (stored === null)
          throw Object.assign(new Error("Missing"), { code: "ENOENT" });
        return stored;
      },
      mkdir: async () => {},
      writeFile: async (_name, data) => {
        if (failSave) throw new Error("Disk full");
        temp = data;
      },
      rename: async () => {
        stored = temp;
      },
    },
    run: async (file, args) => {
      assert.equal(file, "amixer");
      if (args.includes("controls"))
        return {
          stdout: present
            ? `numid=${numid},iface=MIXER,name='rt714 FU0E Boost'\nnumid=25,iface=MIXER,name='rt714 FU0C Boost'\nnumid=26,iface=MIXER,name='Speaker Boost'`
            : "",
        };
      assert.equal(args[3], `numid=${numid}`);
      if (args.includes("cset")) {
        writes.push(args);
        if (!ignoreWrite) values = args[4].split(",").map(Number);
      }
      return { stdout: detail() };
    },
  };
  return {
    options,
    writes,
    values: () => values,
    stored: () => JSON.parse(stored),
    changeNumid: (value) => {
      numid = value;
    },
    disappear: () => {
      present = false;
    },
    reset: () => {
      values = Array(8).fill(0);
    },
    failSave: () => {
      failSave = true;
    },
    ignoreWrite: () => {
      ignoreWrite = true;
    },
    seed: (value) => {
      stored = JSON.stringify(value);
    },
  };
}

test("discovers the digital SoundWire boost, excluding unused and speaker controls", async () => {
  const f = fixture();
  const c = createNativeAudioInputController(f.options);
  assert.deepEqual(await c.get(), {
    supported: true,
    message: null,
    controls: [
      {
        id: "sofsoundwire:rt714%20FU0E%20Boost",
        label: "Interne SoundWire-Mikrofone",
        currentDb: 0,
        optionsDb: [0, 10, 20, 30],
      },
    ],
  });
  assert.equal(
    parseBoost("type=INTEGER,access=rw,values=1,min=0,max=3\n: values=0"),
    null
  );
});

test("sets every microphone channel, verifies the result and restores by stable ID after renumbering", async () => {
  const f = fixture();
  const c = createNativeAudioInputController(f.options);
  const id = (await c.get()).controls[0].id;
  assert.equal((await c.setBoost({ id, db: 10 })).controls[0].currentDb, 10);
  assert.deepEqual(f.values(), Array(8).fill(1));
  assert.equal(f.stored().boosts[id], 10);
  f.reset();
  f.changeNumid("82");
  await createNativeAudioInputController(f.options).restore();
  assert.deepEqual(f.values(), Array(8).fill(1));
  assert.equal(f.writes.at(-1)[3], "numid=82");
  await c.setBoost({ id, db: 0 });
  f.reset();
  await c.restore();
  assert.equal(f.stored().boosts[id], 0);
});

test("rejects malformed requests, unsupported gains and stale controls without writing", async () => {
  const f = fixture();
  const c = createNativeAudioInputController(f.options);
  const id = (await c.get()).controls[0].id;
  for (const request of [
    null,
    [],
    { id, db: 10, command: "reboot" },
    { id: "$(reboot)", db: 10 },
    { id, db: "10" },
    { id, db: -10 },
    { id, db: 40 },
    { id, db: 11 },
    { id, db: NaN },
  ]) {
    await assert.rejects(c.setBoost(request));
  }
  f.disappear();
  await assert.rejects(c.setBoost({ id, db: 10 }), /nicht mehr verfügbar/);
  assert.equal(f.writes.length, 0);
});

test("rolls hardware back when saving fails; does not save unconfirmed hardware writes", async () => {
  const f = fixture();
  const c = createNativeAudioInputController(f.options);
  const id = (await c.get()).controls[0].id;
  f.failSave();
  await assert.rejects(c.setBoost({ id, db: 10 }), /Disk full/);
  assert.deepEqual(f.values(), Array(8).fill(0));
  f.ignoreWrite();
  await assert.rejects(c.setBoost({ id, db: 20 }), /nicht übernommen/);
  assert.deepEqual(f.values(), Array(8).fill(0));
});

test("ignores unavailable or invalid stored gains and serializes concurrent updates", async () => {
  const f = fixture();
  const c = createNativeAudioInputController(f.options);
  const id = (await c.get()).controls[0].id;
  f.seed({ version: 1, boosts: { [id]: 100, stale: 10 } });
  await c.restore();
  assert.equal(f.writes.length, 0);
  await Promise.all([c.setBoost({ id, db: 10 }), c.setBoost({ id, db: 20 })]);
  assert.deepEqual(f.values(), Array(8).fill(2));
  assert.equal(f.stored().boosts[id], 20);
});

test("reports unsupported platforms and missing ALSA without invoking a mutation", async () => {
  const f = fixture();
  const c = createNativeAudioInputController({
    ...f.options,
    platform: "darwin",
  });
  assert.equal((await c.get()).supported, false);
  await c.restore();
  const unavailable = createNativeAudioInputController({
    ...f.options,
    run: async () => {
      throw new Error("Missing amixer");
    },
  });
  assert.match((await unavailable.get()).message, /nicht gelesen/);
  assert.equal(f.writes.length, 0);
});
