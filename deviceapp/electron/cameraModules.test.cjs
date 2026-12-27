const test = require("node:test");
const assert = require("node:assert/strict");
const { ROOTS, validateManifest } = require("./balena/camera-modules.cjs");
const { consumers, pipeline } = require("./balena/camera-service.cjs");
const host = { arch: "x64", kernel: "6.18.6-yocto-standard", vendor: "Dell Inc.", product: "Latitude 7320 Detachable" };
const bundle = () => ({ version: 1, ...host, modules: ROOTS.map(name => ({ name, file: `${name}.ko`, sha256: "a".repeat(64), dependencies: [] })) });

test("camera bundle rejects other hardware, kernels and unsafe module entries", () => {
  assert.equal(validateManifest(bundle(), host).size, ROOTS.length);
  for (const field of ["arch", "kernel", "vendor", "product"]) {
    assert.throws(() => validateManifest(bundle(), { ...host, [field]: "other" }), /does not match/);
  }
  for (const field of ["file", "name", "sha256"]) {
    const bad = bundle(); bad.modules[0][field] = "../../untrusted";
    assert.throws(() => validateManifest(bad, host), /Invalid/);
  }
  const missing = bundle(); missing.modules.pop();
  assert.throws(() => validateManifest(missing, host), /Missing/);
  const cycle = bundle(); cycle.modules[0].dependencies = [ROOTS[1]]; cycle.modules[1].dependencies = [ROOTS[0]];
  assert.throws(() => validateManifest(cycle, host), /Circular/);
  const optional = bundle();
  optional.modules.push({ name: "intel_ipu6_psys", file: "intel_ipu6_psys.ko", sha256: "b".repeat(64), dependencies: ["intel_ipu6"] });
  assert.equal(validateManifest(optional, host).size, ROOTS.length + 1);
  optional.modules.at(-1).dependencies = ["intel_ipu6_psys"];
  assert.throws(() => validateManifest(optional, host), /Circular/);
});

test("Intel path uses native full-HD NV12 without software colour corrections", () => {
  const active = pipeline(true, "intel"), idle = pipeline(false, "intel");
  assert.ok(active.includes("icamerasrc"));
  assert.ok(active.includes("device-name=ov5675-uf"));
  assert.ok(active.includes("video/x-raw,format=NV12,width=1920,height=1080,framerate=30/1,colorimetry=bt709"));
  assert.ok(active.includes("color-range=reduced"));
  assert.ok(active.includes("video/x-raw,format=YUY2,colorimetry=bt709"));
  assert.ok(!active.some(arg => /contrast=|gamma=|saturation=/.test(arg)));
  assert.ok(idle.includes("video/x-raw,format=YUY2,width=1920,height=1080,framerate=30/1,colorimetry=bt709"));
  assert.ok(!idle.includes("icamerasrc"));
});

test("camera demand excludes the producer, tolerates exiting processes and detects browser readers", async () => {
  const readdir = async path => path === "/proc" ? ["10", "20", "30", "self"] : path === "/proc/20/fd" ? ["4", "5"] : Promise.reject(new Error("Process exited"));
  const readlink = async path => path.endsWith("/4") ? "/dev/video100" : Promise.reject(new Error("Closed fd"));
  assert.equal(await consumers(10, { readdir, readlink }), true);
  assert.equal(await consumers(20, { readdir, readlink }), false);
  assert.equal(await consumers(10, { readdir, readlink: async () => "/dev/video0" }), false);
});

test("idle producer never opens the physical sensor; active path stays on the fixed loopback", () => {
  assert.ok(!pipeline(false).includes("libcamerasrc"));
  assert.ok(pipeline(true).includes("libcamerasrc"));
  for (const real of [false, true]) {
    assert.ok(pipeline(real).includes("location=/dev/video100"));
    assert.ok(!pipeline(real).some(arg => arg.startsWith("tcp") || arg.startsWith("http")));
  }
});

test("rear camera has its own sensor and loopback and cannot fall back to the front sensor", async () => {
  const { CAMERAS } = require("./balena/camera-service.cjs");
  const rear = pipeline(true, "intel", CAMERAS.rear);
  assert.ok(rear.includes("device-name=ov8856-uf"));
  assert.ok(rear.includes("location=/dev/video101"));
  assert.ok(!rear.includes("device-name=ov5675-uf"));
  assert.throws(() => pipeline(true, "software", CAMERAS.rear), /requires/);
  const readdir = async p => p === "/proc" ? ["20"] : ["4"];
  const readlink = async () => "/dev/video101";
  assert.equal(await consumers(10, { readdir, readlink }), false);
  assert.equal(await consumers(10, { readdir, readlink, device: CAMERAS.rear.device }), true);
});
