/* Optional, explicitly provisioned Dell IPU6 modules; never build or download at boot. */
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);
const BUNDLE = "/data/hardware/camera";
// Power providers must be present before the controller creates sensor devices.
const ROOTS = ["v4l2loopback", "clk_tps68470", "tps68470_regulator", "gpio_tps68470", "intel_skl_int3472_tps68470", "intel_ipu6_isys", "ov5675"];
const OPTIONAL_ROOTS = ["intel_ipu6_psys", "ov8856", "dw9714"];
const normalize = name => name.replaceAll("-", "_");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function validateManifest(manifest, host) {
  if (manifest.version !== 1 || manifest.arch !== "x64" || host.arch !== manifest.arch ||
      manifest.vendor !== "Dell Inc." || manifest.product !== "Latitude 7320 Detachable" ||
      manifest.vendor !== host.vendor || manifest.product !== host.product || manifest.kernel !== host.kernel) {
    throw new Error("Camera module bundle does not match this tablet and kernel.");
  }
  if (!Array.isArray(manifest.modules) || !manifest.modules.length || manifest.modules.length > 100) throw new Error("Invalid camera module list.");
  const names = new Set();
  for (const entry of manifest.modules) {
    if (!/^[a-z0-9_]+$/.test(entry.name) || names.has(entry.name) || entry.file !== `${entry.name}.ko` ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) || !Array.isArray(entry.dependencies) ||
        !entry.dependencies.every(name => /^[a-z0-9_]+$/.test(name))) throw new Error("Invalid camera module entry.");
    names.add(entry.name);
  }
  for (const root of ROOTS) if (!names.has(root)) throw new Error(`Missing camera module: ${root}`);
  const visiting = new Set(), visited = new Set(), entries = new Map(manifest.modules.map(entry => [entry.name, entry]));
  function visit(name) {
    if (visiting.has(name)) throw new Error("Circular camera module dependency.");
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dependency of entries.get(name)?.dependencies || []) visit(dependency);
    visiting.delete(name); visited.add(name);
  }
  ROOTS.forEach(visit);
  OPTIONAL_ROOTS.filter(name => names.has(name)).forEach(visit);
  return entries;
}

async function hostIdentity() {
  const read = file => fs.readFile(`/sys/class/dmi/id/${file}`, "utf8").then(text => text.trim());
  return { arch: os.arch(), kernel: os.release(), vendor: await read("sys_vendor"), product: await read("product_name") };
}

async function load(directory = BUNDLE) {
  let manifest;
  try { manifest = JSON.parse(await fs.readFile(path.join(directory, "manifest.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  const entries = validateManifest(manifest, await hostIdentity());
  for (const id of ["OVTI5678:00", "INT3472:07"]) {
    if (!(await fs.stat(`/sys/bus/acpi/devices/${id}`)).isDirectory()) throw new Error(`Missing camera hardware: ${id}`);
  }
  // Verify the entire bundle before inserting even its first module.
  for (const entry of entries.values()) {
    const file = path.join(directory, entry.file);
    if (!(await fs.lstat(file)).isFile() || digest(await fs.readFile(file)) !== entry.sha256) throw new Error(`Invalid camera module checksum: ${entry.name}`);
    const { stdout } = await run("modinfo", ["-F", "vermagic", file]);
    if (stdout.trim().split(/\s/)[0] !== manifest.kernel) throw new Error(`Camera module kernel mismatch: ${entry.name}`);
  }
  const active = new Set((await fs.readFile("/proc/modules", "utf8")).split("\n").map(line => line.split(" ")[0]));
  async function insert(name) {
    if (active.has(name)) return;
    const entry = entries.get(name);
    if (entry) {
      for (const dependency of entry.dependencies) await insert(dependency);
      const args = [path.join(directory, entry.file)];
      if (name === "v4l2loopback") {
        if (await fs.stat("/sys/class/video4linux/video100").then(() => true, () => false)) throw new Error("Camera device video100 is already occupied.");
        const rear = entries.has("ov8856") && entries.has("dw9714");
        if (rear && await fs.stat("/sys/class/video4linux/video101").then(() => true, () => false)) throw new Error("Camera device video101 is already occupied.");
        args.push(rear ? "video_nr=100,101" : "video_nr=100",
          rear ? 'card_label="OMAT Frontkamera,OMAT Rückkamera"' : 'card_label="OMAT Frontkamera"',
          rear ? "exclusive_caps=1,1" : "exclusive_caps=1", "max_buffers=4");
      }
      await run("insmod", args, { timeout: 15_000 });
    } else {
      // Dependencies already supplied by balenaOS use its own module index.
      await run("modprobe", [name], { timeout: 15_000 });
    }
    active.add(name);
  }
  for (const name of ROOTS) await insert(name);
  for (const name of OPTIONAL_ROOTS) if (entries.has(name)) {
    try { await insert(name); }
    catch (error) { console.warn(`[camera] Optional ${name} unavailable: ${error.message}`); }
  }
  // A registered V4L2 node alone does not prove a sensor is working.
  const readDriver = p => fs.readlink(p).then(link => path.basename(link), () => "");
  for (let attempt = 0; attempt < 100; attempt++) {
    const ipu = await readDriver("/sys/bus/pci/devices/0000:00:05.0/driver");
    const sensor = await readDriver("/sys/bus/i2c/devices/i2c-OVTI5678:00/driver");
    if (ipu === "intel-ipu6" && sensor === "ov5675") {
      console.info("[kiosk] Dell IPU6 and front sensor are bound; camera capture still requires the image pipeline.");
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Camera modules loaded but IPU6/front sensor did not bind.");
}

if (require.main === module) load().catch(error => { console.error(`[kiosk] Camera drivers unavailable: ${error.message}`); process.exitCode = 1; });
module.exports = { ROOTS, OPTIONAL_ROOTS, normalize, digest, validateManifest, hostIdentity, load };
