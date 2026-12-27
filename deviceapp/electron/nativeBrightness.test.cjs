const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  createNativeBrightnessController,
  normalizePercent,
} = require("./nativeBrightness.cjs");

test("normalizes native brightness percentages", () => {
  assert.equal(normalizePercent(49.6), 50);
  assert.throws(() => normalizePercent(-1), /zwischen 0 und 100/);
  assert.throws(() => normalizePercent(101), /zwischen 0 und 100/);
});

test("reads and writes a Linux sysfs backlight", async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "avmk-brightness-"));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const displayDirectory = path.join(directory, "display0");
  await fs.mkdir(displayDirectory);
  await fs.writeFile(path.join(displayDirectory, "max_brightness"), "255\n");
  await fs.writeFile(path.join(displayDirectory, "brightness"), "128\n");

  const brightness = createNativeBrightnessController({
    platform: "linux",
    backlightDirectory: directory,
  });

  const initial = await brightness.get();
  assert.equal(initial.available, true);
  assert.equal(initial.percent, 50);
  assert.equal(initial.controller, "linux-backlight");

  const updated = await brightness.set(75);
  assert.equal(updated.percent, 75);
  assert.equal(
    await fs.readFile(path.join(displayDirectory, "brightness"), "utf8"),
    "191\n",
  );
});

test("reports an unavailable Linux backlight without rejecting", async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "avmk-brightness-"));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const brightness = createNativeBrightnessController({
    platform: "linux",
    backlightDirectory: directory,
  });

  assert.deepEqual(await brightness.get(), {
    available: false,
    percent: null,
    controller: "linux-backlight",
    message: "Linux stellt keinen steuerbaren Bildschirm bereit.",
  });
});

test("uses Windows WMI with a bounded numeric value", async () => {
  const invocations = [];
  const brightness = createNativeBrightnessController({
    platform: "win32",
    run: async (file, args) => {
      invocations.push({ file, args });
      return { stdout: "42" };
    },
  });

  const result = await brightness.set(42);

  assert.equal(result.percent, 42);
  assert.equal(invocations.length, 2);
  assert.equal(invocations[0].file, "powershell.exe");
  assert.match(invocations[0].args.at(-1), /\$value = \[byte\]42/);
});
