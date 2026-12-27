import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { identifyPackage, catalog } from "../../../companion/packages/api/src/marketplace/packages.ts";
import { resolveImport, validFramePackage } from "../../../companion/packages/web/src/components/SettingsApps/components/Marketplace/package.ts";
import { createRequire } from "node:module";

// Use the device workspace's TypeScript resolver for its Vite-style imports.
const deviceRequire = createRequire(new URL("../../../deviceapp/package.json", import.meta.url));
const { deviceInstallations } = deviceRequire("tsx/cjs/api").require(
  "../../../deviceapp/src/apps/marketplace/contract.ts", import.meta.url,
);

const script = fileURLToPath(new URL("../server.mjs", import.meta.url));

test("MCP stdio → package → Companion import → API → device", async t => {
  const output = await mkdtemp(join(tmpdir(), "omat-export-"));
  const client = new Client({ name: "omat-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await rm(output, { recursive: true, force: true });
  });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [script], env: { OMAT_APP_OUTPUT: output },
  }));
  const call = (name, args) => client.callTool({ name, arguments: args });
  const result = async (name, args = {}) => {
    const response = await call(name, args);
    assert.ok(!response.isError, response.content[0]?.text);
    return response.structuredContent;
  };
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name).sort(), [
    "omat_build_app", "omat_create_app", "omat_create_frame", "omat_get_capabilities", "omat_list_templates", "omat_preview_app", "omat_validate_app",
  ]);
  assert.equal((await result("omat_get_capabilities")).builtins.apps.length, 37);
  assert.deepEqual((await result("omat_list_templates")).templates, catalog);
  const sdk = await client.readResource({ uri: "omat://sdk/v1" });
  assert.deepEqual(JSON.parse(sdk.contents[0].text).examples, catalog);
  const example = {
    id: "private.wochenmarkt", name: "Wochenmarkt",
    view: { type: "checklist", quickAdd: ["Käse", "Tee"], companionQuickAdd: ["Brot"] },
  };
  const draft = await result("omat_create_app", example);
  assert.equal(draft.package.manifest.version, "1.0.0");
  assert.equal(draft.source, "private");
  const input = { package: draft.package };
  assert.deepEqual(await result("omat_validate_app", input), draft);
  const preview = await result("omat_preview_app", input);
  assert.ok(preview.device.controls.includes("Käse"));
  assert.ok(preview.companion.controls.includes("Brot"));
  assert.ok(!preview.device.permissions.includes("items.setDone"));
  assert.ok(preview.companion.permissions.includes("items.setDone"));
  assert.deepEqual(await readdir(output), []);

  const built = await result("omat_build_app", input);
  assert.equal(built.installed, false);
  assert.ok(built.path.startsWith(output + "/app-"));
  const raw = await readFile(built.path);
  assert.equal(createHash("sha256").update(raw).digest("hex"), built.sha256);
  const imported = resolveImport(JSON.parse(raw), catalog);
  assert.deepEqual(identifyPackage(imported), draft);
  const card = await result("omat_create_app", {
    id: "community.fragen", name: "Fragen", version: "1.1.3",
    view: { type: "cards", cards: [{ title: "Winter", body: "Magst du Schnee?" }] },
  });
  for (const [i, pkg] of [...catalog, imported, card.package].entries()) {
    const normalized = identifyPackage(resolveImport(pkg, catalog)).package;
    const record = { installationId: String(i).padStart(24, "0"), appId: pkg.manifest.id, package: normalized, items: [] };
    assert.deepEqual(deviceInstallations({ installations: [record] }), [record]);
  }
  assert.notEqual((await result("omat_build_app", input)).path, built.path);
  for (const id of ["../tmp", "private.x/foo", "official.test", "community.einkaufsliste"]) {
    assert.equal((await call("omat_create_app", { ...example, id })).isError, true);
  }
  const bad = { ...draft.package, script: "code" };
  assert.equal((await call("omat_build_app", { package: bad })).isError, true);
  assert.equal((await call("omat_build_app", { ...input, path: "/" })).isError, true);
  assert.equal((await readdir(output)).length, 2);
  const spec = await client.readResource({ uri: "omat://sdk/v2" });
  const { example: view } = JSON.parse(spec.contents[0].text);
  const frame = {
    id: "community.counter", name: "Zähler", device: view, companion: { ...view, invoke: true },
    image: "ghcr.io/test/counter@sha256:" + "d".repeat(64),
  };
  const draft2 = await result("omat_create_frame", frame);
  assert.equal(draft2.requiresSignature, true);
  assert.equal(validFramePackage(draft2.package), true);
  assert.throws(() => resolveImport(draft2.package, catalog));
  const pkg2 = { package: draft2.package };
  assert.deepEqual(await result("omat_validate_app", pkg2), draft2);
  assert.equal((await result("omat_preview_app", pkg2)).device.executed, false);
  assert.equal((await result("omat_build_app", pkg2)).source, "unsigned");
  const installation = {
    ...pkg2, appId: frame.id, installationId: "1".repeat(24), items: [], digest: draft2.digest,
  };
  assert.deepEqual(deviceInstallations({ installations: [installation] }), [installation]);
  assert.equal((await call("omat_create_frame", { ...frame, image: "ghcr.io/test/counter:latest" })).isError, true);
});
