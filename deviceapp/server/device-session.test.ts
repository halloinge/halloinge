import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import WebSocket, { WebSocketServer } from "ws";
import { requireDeviceSession } from "./device-session.js";
import { createCallServer } from "./ws/calls.js";

const key = "avmk_" + "a".repeat(64);
const id = "1".repeat(24);
const session = { id, patient: "2".repeat(24), organization: "3".repeat(24) };

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  return "127.0.0.1:" + address.port;
}

test("protected device services verify credentials and device assignment on each request", async t => {
  const request = globalThis.fetch;
  let response = Response.json(session);
  const verify = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.ok(url.endsWith("/devices/session"));
    assert.equal(new Headers(init.headers).get("x-device-key"), key);
    assert.equal(init.redirect, "error");
    return response.clone();
  });
  const app = express();
  app.use("/api", requireDeviceSession);
  app.use((_req, res) => res.json(res.locals.deviceSession));
  const server = createServer(app);
  t.after(() => { server.close(); });
  const url = "http://" + await listen(server) + "/api/";
  const get = (path: string) => request(url + path, { headers: { "x-device-key": key } });
  assert.equal((await request(url + "weather")).status, 401);
  assert.equal((await get("home-assistant/action")).status, 403);
  assert.equal((await get("proxy/devices/me")).status, 403);
  assert.equal(verify.mock.callCount(), 0);
  for (const path of [
    "proxy/devices/photos/" + id, "proxy/devices/intake-background/image",
    "proxy/devices/medication-intakes/" + "a".repeat(64), "proxy/devices/ledlight/" + id,
    "proxy/calendars/" + id,
  ]) {
    assert.equal((await get(path)).status, 200);
  }
  verify.mock.resetCalls();
  assert.deepEqual(await (await get("weather")).json(), session);
  assert.equal((await get("ai/log/" + session.patient)).status, 403);
  response = Response.json({ ...session, patient: null });
  assert.equal((await get("yolo")).status, 403);
  response = new Response(null, { status: 401 });
  assert.equal((await get("weather")).status, 401);
  response = new Response(null, { status: 500 });
  assert.equal((await get("ai/realtime-session")).status, 503);
  assert.equal(verify.mock.callCount(), 5);
});

test("same-origin call bridge accepts only the upstream device identity and propagates revocation", async t => {
  const upstream = createServer();
  const address = await listen(upstream);
  const ws = new WebSocketServer({ server: upstream });
  const local = createServer();
  const bridge = createCallServer("http://" + address + "/v1/");
  local.on("upgrade", (req, stream, head) => {
    bridge.handleUpgrade(req, stream, head, client => bridge.emit("connection", client, req));
  });
  const client = new WebSocket("ws://" + await listen(local) + "/calls?userId=untrusted");
  t.after(() => {
    client.terminate();
    bridge.close();
    local.close();
    ws.close();
    upstream.close();
  });
  await once(client, "open");
  const auth = { type: "authenticate", deviceId: id, deviceToken: key };
  client.send(JSON.stringify({ ...auth, userId: "untrusted" }));
  const [peer, req] = await once(ws, "connection");
  assert.equal(req.url, "/v1/companion/ws/calls");
  assert.deepEqual(JSON.parse(String((await once(peer, "message"))[0])), auth);
  const ready = { type: "ready", userId: "device." + id };
  peer.send(JSON.stringify(ready));
  assert.deepEqual(JSON.parse(String((await once(client, "message"))[0])), ready);
  client.send(JSON.stringify({ type: "hangup" }));
  assert.equal(JSON.parse(String((await once(peer, "message"))[0])).type, "hangup");
  peer.close(1008);
  assert.equal((await once(client, "close"))[0], 1008);
});
