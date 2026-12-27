import { once } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import express, { type ErrorRequestHandler } from "express";
import { HttpError } from "../http-utils.js";

test("the device marketplace bridge forwards only the authenticated device and validated add requests", async t => {
  const request = globalThis.fetch;
  const previous = process.env.MEMO_API_URL;
  process.env.MEMO_API_URL = "https://example.test/v1/";
  t.after(() => {
    if (previous === undefined) delete process.env.MEMO_API_URL;
    else process.env.MEMO_API_URL = previous;
  });
  const { registerMarketplaceRoutes } = await import("./marketplace.js");
  const key = "avmk_" + "a".repeat(64);
  const headers = { "x-device-key": key, cookie: "ignore", authorization: "ignore" };
  const id = "community.einkaufsliste";
  const add = { action: "items.add", installationId: "b".repeat(24), title: "Milch", operationId: "test-1" };
  const invocation = { installationId: "c".repeat(24), digest: "f".repeat(64), payload: { count: 1 } };
  let invocationResponse: object = { result: { count: 2 } };
  let revoked = false;
  const upstream = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const forwarded = new Headers(init.headers);
    assert.equal(forwarded.get("x-device-key"), key);
    assert.equal(forwarded.get("authorization"), null);
    assert.equal(forwarded.get("cookie"), null);
    assert.equal(init.redirect, "error");
    if (url === "https://example.test/v1/marketplace/device/community.counter/invoke") {
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(String(init.body)), invocation);
      return Response.json(invocationResponse);
    }
    if (init.method === "POST") {
      assert.equal(url, "https://example.test/v1/marketplace/device/" + id + "/actions");
      assert.deepEqual(JSON.parse(String(init.body)), add);
      return Response.json({});
    }
    assert.equal(url, "https://example.test/v1/marketplace/device");
    if (revoked) return Response.json({ details: "internal" }, { status: 403 });
    return Response.json({ installations: [] }, { headers: { "set-cookie": "ignore" } });
  });
  const app = express();
  registerMarketplaceRoutes(app);
  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    response.status(error instanceof HttpError ? error.status : 500).end();
  };
  app.use(handleError);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  const url = `http://127.0.0.1:${address.port}/api/device-pairing/marketplace`;
  const post = (body: unknown, appId = id) => request(url + "/" + appId + "/actions", {
    method: "POST", headers, body: JSON.stringify(body),
  });

  assert.equal((await request(url)).status, 401);
  assert.equal((await post(add, "settings")).status, 400);
  assert.equal((await post({ ...add, action: "items.setDone" })).status, 400);
  assert.equal((await post({ ...add, installationId: undefined })).status, 400);
  assert.equal((await post({ ...add, patientId: "other" })).status, 400);
  assert.equal((await post({ ...add, title: " " })).status, 400);
  assert.equal(upstream.mock.callCount(), 0);

  const snapshot = await request(url + "?patientId=ignored", { headers });
  assert.equal(snapshot.headers.get("cache-control"), "private, no-store");
  assert.equal(snapshot.headers.get("set-cookie"), null);
  assert.deepEqual(await snapshot.json(), { installations: [] });
  assert.equal((await post(add)).status, 200);
  revoked = true;
  const denied = await request(url, { headers });
  assert.equal(denied.status, 403);
  assert.doesNotMatch(await denied.text(), /internal/);
  assert.equal(upstream.mock.callCount(), 3);

  const invoke = (body: unknown, appId = "community.counter") => request(url + "/" + appId + "/invoke", {
    method: "POST", headers, body: JSON.stringify(body),
  });
  assert.equal((await invoke({ ...invocation, digest: undefined })).status, 400);
  assert.equal((await invoke({ ...invocation, user: "other" })).status, 400);
  assert.equal((await invoke(invocation, "private.counter")).status, 400);
  assert.equal((await invoke({ ...invocation, payload: "a".repeat(13 * 1024) })).status, 400);
  assert.equal(upstream.mock.callCount(), 3);
  const response = await invoke(invocation);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), invocationResponse);
  invocationResponse = { result: true, state: "must not leak" };
  assert.equal((await invoke(invocation)).status, 502);
  invocationResponse = { result: "a".repeat(24 * 1024) };
  assert.equal((await invoke(invocation)).status, 502);
});
