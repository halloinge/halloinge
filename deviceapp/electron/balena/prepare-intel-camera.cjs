// Provision an already-built, private runtime. No compilation/download at boot.
const fs = require("node:fs/promises");
const path = require("node:path");
const { constants } = require("node:fs");
const { digest, hostIdentity } = require("./camera-modules.cjs");
const { validateManifest, verify } = require("./camera-intel.cjs");

async function prepare(source, destination, { identify = hostIdentity } = {}) {
  if (!source || !destination) throw new Error("Usage: node prepare-intel-camera.cjs <runtime-directory> <new-bundle-directory>");
  const host = await identify();
  const manifest = { version: 1, ...host, files: [] };
  async function walk(directory, relative = "") {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name), name = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(file, name);
      else if (entry.isFile() && name !== "manifest.json") manifest.files.push({ path: name, sha256: digest(await fs.readFile(file)) });
      else throw new Error(`Unexpected runtime file: ${name}`);
    }
  }
  await walk(path.resolve(source));
  validateManifest(manifest, host);
  await fs.mkdir(destination); // Refuse to overwrite a provisioned bundle.
  for (const entry of manifest.files) {
    const target = path.join(destination, entry.path);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(source, entry.path), target, constants.COPYFILE_EXCL);
  }
  await fs.writeFile(path.join(destination, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  await verify(destination, host);
  console.info(`Prepared and verified ${manifest.files.length} Intel camera files.`);
}
if (require.main === module) prepare(process.argv[2], process.argv[3]).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { prepare };
