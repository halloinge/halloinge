import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import { registerAppVersionRoute } from "./app-version";

test("serves fresh public build metadata and fails closed when the artifact is missing", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "device-app-version-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const app = express();
  registerAppVersionRoute(app, directory);
  app.use((_request, response) => response.status(401).send("auth / SPA fallback"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing server address");
  const url = `http://127.0.0.1:${address.port}/app-version.json`;
  const missing = await fetch(url);
  assert.equal(missing.status, 503);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.deepEqual(await missing.json(), { error: "Build unavailable" });
  for (const buildId of ["release-a", "release-b"]) {
    await writeFile(path.join(directory, "app-version.json"), JSON.stringify({ buildId }));
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type") || "", /application\/json/);
    assert.deepEqual(await response.json(), { buildId });
  }
});
