/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const { configureHomeAssistantVm, validateOptions } = require("./home-assistant-vm-options.cjs");

const root = path.resolve(__dirname, "../..");
const includeRemote = process.argv.includes("--remote");
const args = process.argv.filter(arg => arg !== "--remote");
const target = args[2];
if (!target || !path.isAbsolute(target) || ![3, 5].includes(args.length) || (args.length === 5 && args[3] !== "--options")) {
  throw new Error("Usage: npm run balena:prepare:home-assistant -- /absolute/path/to/new-directory [--options options.json] [--remote]");
}
const options = args[4] ? JSON.parse(fs.readFileSync(args[4], "utf8")) : {};
validateOptions(options);
const destination = path.resolve(target);
if (fs.existsSync(destination)) throw new Error("Destination must not exist; existing files are never overwritten.");
if (destination.startsWith(`${root}${path.sep}`)) throw new Error("Choose a destination outside this repository.");

const compose = JSON.parse(execFileSync("docker", [
  "compose", "--env-file", "/dev/null", "-f", "docker-compose.yml", "-f", "docker-compose.home-assistant.yml",
  ...(includeRemote ? ["-f", "docker-compose.home-assistant-remote.yml"] : []),
  "config", "--no-normalize", "--no-path-resolution", "--no-interpolate", "--format", "json",
], { cwd: root, encoding: "utf8" }));
// Balena consumes one Compose v2 file. Emit JSON (valid YAML) and short volume
// syntax, without modern Compose's project names or implicit networks.
const manifest = { version: "2.1", services: compose.services, volumes: compose.volumes };
for (const service of Object.values(manifest.services)) {
  service.volumes = service.volumes?.map(volume => {
    if (typeof volume === "string") return volume;
    if (volume.type !== "volume" || Object.keys(volume.volume || {}).length) {
      throw new Error("Review the staging script before adding custom mounts.");
    }
    return `${volume.source}:${volume.target}${volume.read_only ? ":ro" : ""}`;
  });
}
configureHomeAssistantVm(manifest, options);
const source = path.join(root, "deviceapp/electron");
fs.mkdirSync(destination);
fs.cpSync(source, path.join(destination, "deviceapp/electron"), {
  recursive: true,
  filter: file => {
    const parts = path.relative(source, file).split(path.sep);
    return !parts.some(part => ["node_modules", "__pycache__", "release", ".git", ".npmrc", ".DS_Store"].includes(part)
      || part === ".env" || part.startsWith(".env."));
  },
});
fs.copyFileSync(path.join(root, ".dockerignore"), path.join(destination, ".dockerignore"));
fs.writeFileSync(path.join(destination, "docker-compose.yml"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Prepared optional Home Assistant OS VM Balena source at ${destination}. Nothing has been deployed.`);
