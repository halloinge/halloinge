const fs = require("node:fs/promises");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

// The Latitude's RT714 powers up on unused analog inputs. UCM enables the
// capture path but does not select its connected digital microphones.
async function configureAudioRouting({ readFile = fs.readFile, run = promisify(execFile) } = {}) {
  const read = async path => String(await readFile(path, "utf8")).trim();
  const [vendor, product] = await Promise.all([
    read("/sys/class/dmi/id/sys_vendor").catch(() => ""),
    read("/sys/class/dmi/id/product_name").catch(() => ""),
  ]);
  if (vendor !== "Dell Inc." || product !== "Latitude 7320 Detachable") return false;
  const cards = await read("/proc/asound/cards");
  const card = /^\s*(\d+)\s+\[sofsoundwire\s*\]/m.exec(cards)?.[1];
  if (!card) return false;
  const selections = [["rt714 ADC 22 Mux", "DMIC3"], ["rt714 ADC 23 Mux", "DMIC4"]];
  const controls = [];
  for (const [name, selected] of selections) {
    const { stdout } = await run("amixer", ["-c", card, "cget", `name=${name}`], { timeout: 5000 });
    const items = [...stdout.matchAll(/Item #(\d+) '([^']+)'/g)];
    const desired = items.find(item => item[2] === selected)?.[1];
    const previous = /: values=(\d+)/.exec(stdout)?.[1];
    if (desired === undefined || previous === undefined) throw new Error("Unsupported RT714 microphone routing.");
    controls.push({ name, desired, previous });
  }
  const changed = [];
  try {
    for (const control of controls) {
      if (control.previous === control.desired) continue;
      changed.push(control);
      await run("amixer", ["-c", card, "cset", `name=${control.name}`, control.desired], { timeout: 5000 });
      const { stdout } = await run("amixer", ["-c", card, "cget", `name=${control.name}`], { timeout: 5000 });
      if (/: values=(\d+)/.exec(stdout)?.[1] !== control.desired) throw new Error("Microphone routing was not applied.");
    }
  } catch (error) {
    for (const control of changed.reverse()) {
      await run("amixer", ["-c", card, "cset", `name=${control.name}`, control.previous], { timeout: 5000 }).catch(() => {});
    }
    throw error;
  }
  return true;
}

if (require.main === module) {
  configureAudioRouting().then(applied => {
    if (applied) console.log("[audio] Latitude digital microphone routing ready.");
  }).catch(error => { console.error(`[audio] Microphone routing: ${error.message}`); process.exitCode = 1; });
}
module.exports = { configureAudioRouting };
