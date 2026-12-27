const test = require("node:test");
const assert = require("node:assert/strict");
const { ROOTS, validateManifest } = require("./balena/audio-modules.cjs");
const { symbolTable, symbolDependencies } = require("./balena/prepare-audio-modules.cjs");
const host = { arch: "x64", kernel: "6.18.6-yocto-standard", vendor: "Dell Inc.", product: "Latitude 7320 Detachable" };
const bundle = () => ({ version: 1, ...host, modules: ROOTS.map(name => ({ name, file: `${name}.ko`, sha256: "a".repeat(64), dependencies: [] })) });
test("audio bundle refuses other hardware, architectures, kernels and malformed paths", () => {
  assert.equal(validateManifest(bundle(), host).size, ROOTS.length);
  for (const field of ["arch", "kernel", "vendor", "product"]) {
    assert.throws(() => validateManifest(bundle(), { ...host, [field]: "different" }), /does not match/);
  }
  const unsafe = bundle(); unsafe.modules[0].file = "../../outside.ko";
  assert.throws(() => validateManifest(unsafe, host), /Invalid/);
  const incomplete = bundle(); incomplete.modules.pop();
  assert.throws(() => validateManifest(incomplete, host), /Missing/);
});
test("audio module dependencies reject duplicate and circular definitions before insertion", () => {
  const duplicate = bundle(); duplicate.modules.push(duplicate.modules[0]);
  assert.throws(() => validateManifest(duplicate, host), /Invalid/);
  const circular = bundle();
  circular.modules[0].dependencies = [ROOTS[1]];
  circular.modules[1].dependencies = [ROOTS[0]];
  assert.throws(() => validateManifest(circular, host), /Circular/);
});
test("Dell audio bundle requires the SDCA codecs selected by ACPI hardware IDs", () => {
  for (const codec of ["snd_soc_rt711_sdca", "snd_soc_rt715_sdca"]) {
    const incomplete = bundle();
    incomplete.modules = incomplete.modules.filter(entry => entry.name !== codec);
    assert.throws(() => validateManifest(incomplete, host), /Missing/);
  }
});
test("recovers missing SoundWire dependencies from exported and undefined ELF symbols", () => {
  const tables = new Map([
    ["snd_soc_rt711", symbolTable("sdw_write_no_pm U\n__devm_regmap_init_sdw U\nprintk U\noptional_symbol w\n")],
    ["soundwire_bus", symbolTable("__ksymtab_sdw_write_no_pm r 0\n")],
    ["regmap_sdw", symbolTable("__ksymtab___devm_regmap_init_sdw r 0\n")],
  ]);
  assert.deepEqual(symbolDependencies("snd_soc_rt711", tables), ["soundwire_bus", "regmap_sdw"]);
  tables.set("duplicate", symbolTable("__ksymtab_sdw_write_no_pm r 0\n"));
  assert.throws(() => symbolDependencies("snd_soc_rt711", tables), /Ambiguous/);
});
