/* Optional, explicitly provisioned SOF modules; never build or download at boot. */
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);
const BUNDLE = "/data/hardware/audio";
// SDCA codec variants are selected by the tablet's ACPI/SoundWire IDs, not by
// ELF imports, so they must be explicit roots alongside the legacy variants.
const ROOTS = ["snd_soc_rt711", "snd_soc_rt711_sdca", "snd_soc_rt715", "snd_soc_rt715_sdca", "snd_soc_rt1316_sdw", "snd_soc_sof_sdw", "soundwire_intel", "snd_sof_pci_intel_tgl"];
const normalize = name => name.replaceAll("-", "_");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function validateManifest(manifest, host) {
  if (manifest.version !== 1 || manifest.arch !== "x64" || host.arch !== manifest.arch ||
      manifest.vendor !== "Dell Inc." || manifest.product !== "Latitude 7320 Detachable" ||
      manifest.vendor !== host.vendor || manifest.product !== host.product || manifest.kernel !== host.kernel) {
    throw new Error("Audio module bundle does not match this tablet and kernel.");
  }
  if (!Array.isArray(manifest.modules) || !manifest.modules.length || manifest.modules.length > 100) throw new Error("Invalid audio module list.");
  const names = new Set();
  for (const entry of manifest.modules) {
    if (!/^[a-z0-9_]+$/.test(entry.name) || names.has(entry.name) || entry.file !== `${entry.name}.ko` ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) || !Array.isArray(entry.dependencies) ||
        !entry.dependencies.every(name => /^[a-z0-9_]+$/.test(name))) throw new Error("Invalid audio module entry.");
    names.add(entry.name);
  }
  for (const root of ROOTS) if (!names.has(root)) throw new Error(`Missing audio module: ${root}`);
  const visiting = new Set(), visited = new Set(), entries = new Map(manifest.modules.map(entry => [entry.name, entry]));
  function visit(name) {
    if (visiting.has(name)) throw new Error("Circular audio module dependency.");
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dependency of entries.get(name)?.dependencies || []) visit(dependency);
    visiting.delete(name); visited.add(name);
  }
  ROOTS.forEach(visit);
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
  // Verify the entire bundle before inserting even its first module.
  for (const entry of entries.values()) {
    const file = path.join(directory, entry.file);
    if (!(await fs.lstat(file)).isFile() || digest(await fs.readFile(file)) !== entry.sha256) throw new Error(`Invalid audio module checksum: ${entry.name}`);
    const { stdout } = await run("modinfo", ["-F", "vermagic", file]);
    if (stdout.trim().split(/\s/)[0] !== manifest.kernel) throw new Error(`Audio module kernel mismatch: ${entry.name}`);
  }
  const active = new Set((await fs.readFile("/proc/modules", "utf8")).split("\n").map(line => line.split(" ")[0]));
  async function insert(name) {
    if (active.has(name)) return;
    const entry = entries.get(name);
    if (entry) {
      for (const dependency of entry.dependencies) await insert(dependency);
      await run("insmod", [path.join(directory, entry.file)], { timeout: 15_000 });
    } else {
      // Dependencies already supplied by balenaOS use its own module index.
      await run("modprobe", [name], { timeout: 15_000 });
    }
    active.add(name);
  }
  for (const name of ROOTS) await insert(name);
  // Device registration is asynchronous; nodes must exist before Pulse starts.
  for (let attempt = 0; attempt < 50; attempt++) {
    if ((await fs.readFile("/proc/asound/cards", "utf8")).includes("sofsoundwire")) {
      console.info("[kiosk] Dell SoundWire audio is ready."); return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("SOF modules loaded but the sound card did not become ready.");
}

if (require.main === module) load().catch(error => { console.error(`[kiosk] Audio drivers unavailable: ${error.message}`); process.exitCode = 1; });
module.exports = { ROOTS, normalize, digest, validateManifest, hostIdentity, load };
