const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { REQUIRED, validateManifest, verify, launch } = require("./balena/camera-intel.cjs");
const { digest } = require("./balena/camera-modules.cjs");
const { prepare } = require("./balena/prepare-intel-camera.cjs");
const host = { arch: "x64", kernel: "6.18.6-yocto-standard", vendor: "Dell Inc.", product: "Latitude 7320 Detachable" };
const manifest = () => ({ version: 1, ...host, files: REQUIRED.map(path => ({ path, sha256: digest(Buffer.from(path)) })) });

test("runtime requires the Dell profile and rejects other hosts and unsafe paths", () => {
  validateManifest(manifest(), host);
  assert.throws(() => validateManifest(manifest(), { ...host, kernel: "other" }), /does not match/);
  const missing = manifest(); missing.files.pop();
  assert.throws(() => validateManifest(missing, host), /Missing/);
  for (const name of ["../file", "/etc/file", "lib/../file", "lib//file", "lib\\file"]) {
    const bad = manifest(); bad.files[0].path = name;
    assert.throws(() => validateManifest(bad, host), /Invalid/);
  }
});

test("runtime verification detects modified libraries and refuses symlink escapes", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "omat-intel-test-"));
  try {
    const info = manifest();
    for (const file of info.files) {
      const target = path.join(dir, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.path);
    }
    await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify(info));
    await verify(dir, host);
    const target = path.join(dir, REQUIRED[0]);
    await fs.writeFile(target, "changed");
    await assert.rejects(verify(dir, host), /checksum mismatch/);
    await fs.unlink(target);
    await fs.symlink("/etc/hosts", target);
    await assert.rejects(verify(dir, host), /checksum mismatch/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("only the camera subprocess receives the private loader and plugin paths", () => {
  const environment = { DISPLAY: ":0", LD_LIBRARY_PATH: "/unrelated" };
  const command = launch(["-q", "videotestsrc"], environment);
  assert.equal(environment.LD_LIBRARY_PATH, "/unrelated");
  assert.match(command.command, /runtime\/lib\/ld-linux-x86-64.so.2$/);
  assert.equal(command.args[0], "--library-path");
  assert.equal(command.env.LD_LIBRARY_PATH, "");
  assert.equal(command.env.GST_PLUGIN_SYSTEM_PATH, "");
  assert.equal(command.env.GST_REGISTRY_FORK, "no");
  assert.equal(command.env.DISPLAY, ":0");
});

test("provisioning copies and verifies a fresh bundle without overwriting an existing one", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "omat-intel-provision-"));
  const source = path.join(dir, "source"), destination = path.join(dir, "bundle");
  try {
    for (const name of REQUIRED) {
      const file = path.join(source, name);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, name);
    }
    await prepare(source, destination, { identify: async () => host });
    await verify(destination, host);
    await assert.rejects(prepare(source, destination, { identify: async () => host }), { code: "EEXIST" });
    await verify(destination, host);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("rear camera requires a complete, verified optional profile while front-only bundles stay valid", async () => {
  const { hasRearProfile, REAR_REQUIRED } = require("./balena/camera-intel.cjs");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "omat-rear-test-"));
  try {
    const info = manifest();
    await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify(info));
    assert.equal(await hasRearProfile(dir, host), false);
    for (const name of REAR_REQUIRED) info.files.push({ path: name, sha256: digest(Buffer.from(name)) });
    for (const entry of info.files) {
      await fs.mkdir(path.dirname(path.join(dir, entry.path)), { recursive: true });
      await fs.writeFile(path.join(dir, entry.path), entry.path);
    }
    await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify(info));
    assert.equal(await hasRearProfile(dir, host), true);
    await fs.writeFile(path.join(dir, REAR_REQUIRED[1]), "modified tuning");
    await assert.rejects(hasRearProfile(dir, host), /checksum mismatch/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
