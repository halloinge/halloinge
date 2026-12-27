// Run on the target with a previously compiled, matching Linux module tree.
// This does not compile sources, install firmware or change the running kernel.
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { ROOTS, normalize, digest, hostIdentity, validateManifest } = require("./audio-modules.cjs");
const run = promisify(execFile);

function symbolTable(output) {
  const exports = new Set(), imports = new Set();
  for (const line of output.split("\n")) {
    const [name, type] = line.trim().split(/\s+/);
    if (type === "U") imports.add(name);
    if (name.startsWith("__ksymtab_") && type?.toLowerCase() === "r") exports.add(name.slice("__ksymtab_".length));
  }
  return { exports, imports };
}

function symbolDependencies(name, tables) {
  const result = new Set();
  for (const symbol of tables.get(name).imports) {
    const owners = [...tables].filter(([other, table]) => other !== name && table.exports.has(symbol)).map(([other]) => other);
    if (owners.length > 1) throw new Error(`Ambiguous provider for ${symbol} required by ${name}`);
    if (owners.length === 1) result.add(owners[0]);
    // Other symbols are provided by the host kernel/module index.
  }
  return [...result];
}

async function prepare(source, destination) {
  if (!source || !destination) throw new Error("Usage: node prepare-audio-modules.cjs <compiled-module-tree> <new-bundle-directory>");
  const candidates = new Map();
  async function walk(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile() && entry.name.endsWith(".ko")) candidates.set(normalize(entry.name.slice(0, -3)), file);
    }
  }
  await walk(path.resolve(source));
  // avatar-base built M=sound and M=drivers/soundwire separately with
  // KBUILD_MODPOST_WARN. Their .modinfo can omit cross-directory dependencies.
  // Recover those from actual undefined symbols and exported symbol tables.
  const tables = new Map();
  for (const [name, file] of candidates) {
    const { stdout } = await run("nm", ["--format=posix", file], { maxBuffer: 4 * 1024 * 1024 });
    tables.set(name, symbolTable(stdout));
  }
  const manifest = { version: 1, ...await hostIdentity(), modules: [] };
  const visited = new Set();
  async function collect(name) {
    if (visited.has(name)) return;
    visited.add(name);
    const file = candidates.get(name);
    if (!file) return; // balenaOS dependency, resolved with modprobe at boot
    const { stdout: version } = await run("modinfo", ["-F", "vermagic", file]);
    if (version.trim().split(/\s/)[0] !== manifest.kernel) throw new Error(`Module does not match running kernel: ${name}`);
    const { stdout } = await run("modinfo", ["-F", "depends", file]);
    const dependencies = [...new Set([...stdout.trim().split(",").filter(Boolean).map(normalize), ...symbolDependencies(name, tables)])];
    for (const dependency of dependencies) await collect(dependency);
    manifest.modules.push({ name, file: `${name}.ko`, sha256: digest(await fs.readFile(file)), dependencies });
  }
  for (const name of ROOTS) await collect(name);
  validateManifest(manifest, await hostIdentity());
  // Refuse to overwrite a previously provisioned working bundle.
  await fs.mkdir(destination);
  for (const entry of manifest.modules) await fs.copyFile(candidates.get(entry.name), path.join(destination, entry.file));
  await fs.writeFile(path.join(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  console.info(`Prepared ${manifest.modules.length} audio modules for ${manifest.product}, ${manifest.kernel}.`);
}

if (require.main === module) prepare(...process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepare, symbolTable, symbolDependencies };
