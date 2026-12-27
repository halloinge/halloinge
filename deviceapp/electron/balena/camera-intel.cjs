// Optional administrator-provisioned Intel ISP and module-specific Dell tuning.
// The private loader keeps its newer C/GStreamer libraries out of Electron.
const fs = require("node:fs/promises");
const path = require("node:path");
const { digest, hostIdentity } = require("./camera-modules.cjs");
const BUNDLE = "/data/hardware/intel-camera";
const PREFIX = "/opt/omat-intel-camera";
const REQUIRED = ["runtime/lib/ld-linux-x86-64.so.2", "runtime/bin/gst-launch-1.0",
  "lib/gstreamer-1.0/libgsticamerasrc.so", "lib/libcamhal/plugins/ipu6.so",
  "config/libcamhal_profile.xml", "config/sensors/ov5675-uf.xml",
  "config/psys_policy_profiles.xml", "config/gcss/graph_descriptor.xml",
  "config/gcss/graph_settings_OV5678_0BF501T3_TGL.xml", "config/OV5678_0BF501T3_TGL.aiqb"];

function validateManifest(manifest, host) {
  if (manifest.version !== 1 || manifest.arch !== "x64" || manifest.vendor !== "Dell Inc." ||
      manifest.product !== "Latitude 7320 Detachable" ||
      ["arch", "vendor", "product", "kernel"].some(key => manifest[key] !== host[key])) {
    throw new Error("Intel camera bundle does not match this tablet and kernel.");
  }
  if (!Array.isArray(manifest.files) || !manifest.files.length || manifest.files.length > 500) throw new Error("Invalid Intel camera file list.");
  const names = new Set();
  for (const file of manifest.files) {
    if (typeof file.path !== "string" || !/^[a-zA-Z0-9_+./-]+$/.test(file.path) ||
        file.path.split("/").some(part => !part || part === "." || part === "..") || names.has(file.path) ||
        !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error("Invalid Intel camera file entry.");
    names.add(file.path);
  }
  for (const name of REQUIRED) if (!names.has(name)) throw new Error(`Missing Intel camera file: ${name}`);
}

async function verify(directory, host = undefined) {
  const manifest = JSON.parse(await fs.readFile(path.join(directory, "manifest.json"), "utf8"));
  validateManifest(manifest, host || await hostIdentity());
  const root = await fs.realpath(directory);
  for (const entry of manifest.files) {
    const file = path.join(root, entry.path);
    if (!(await fs.lstat(file)).isFile() || !(await fs.realpath(file)).startsWith(`${root}/`) ||
        digest(await fs.readFile(file)) !== entry.sha256) throw new Error(`Intel camera checksum mismatch: ${entry.path}`);
  }
}

async function activate() {
  if (!(await fs.access(`${BUNDLE}/manifest.json`).then(() => true, () => false))) return false;
  await verify(BUNDLE);
  await fs.access("/sys/module/intel_ipu6_psys");
  if (!(await fs.stat("/dev/ipu-psys0")).isCharacterDevice()) throw new Error("Intel PSYS device is unavailable.");
  try { await fs.symlink(BUNDLE, PREFIX); }
  catch (error) {
    if (error.code !== "EEXIST" || await fs.realpath(PREFIX) !== await fs.realpath(BUNDLE)) throw error;
  }
  return true;
}

const REAR_REQUIRED = ["config/sensors/ov8856-uf.xml", "config/OV8856_0BA801T3_TGL.aiqb", "config/gcss/graph_settings_ov8856.xml"];
async function hasRearProfile(directory = BUNDLE, host = undefined) {
  let manifest;
  try { manifest = JSON.parse(await fs.readFile(path.join(directory, "manifest.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
  if (!REAR_REQUIRED.every(name => manifest.files?.some(file => file.path === name))) return false;
  await verify(directory, host);
  return true;
}

function launch(args, environment = process.env) {
  return {
    command: `${PREFIX}/runtime/lib/ld-linux-x86-64.so.2`,
    args: ["--library-path", `${PREFIX}/lib:${PREFIX}/runtime/lib`, `${PREFIX}/runtime/bin/gst-launch-1.0`, ...args],
    env: { ...environment, LD_LIBRARY_PATH: "", GST_PLUGIN_PATH: `${PREFIX}/lib/gstreamer-1.0`,
      GST_PLUGIN_SYSTEM_PATH: "", GST_REGISTRY: "/tmp/omat-intel-camera-registry.bin", GST_REGISTRY_FORK: "no",
      CAMERA_CFG_PATH: `${PREFIX}/config/`, cameraDebug: "96" },
  };
}

module.exports = { BUNDLE, PREFIX, REQUIRED, REAR_REQUIRED, validateManifest, verify, activate, hasRearProfile, launch };
