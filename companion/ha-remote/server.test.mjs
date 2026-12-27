import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createCipheriv, randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import {
  createGateway,
  decryptGrant,
  installationHost,
  tunnelPolicy,
  readConfig,
} from "./server.mjs";

const id = "a".repeat(24);
const domain = "ha.example.org";
const host = `${id}.${domain}`;
const key = randomBytes(32);
const revision = "b".repeat(64);
function ticket(overrides = {}) {
  const payload = {
    deviceId: id,
    host,
    authorization: "Bearer caretaker",
    revision,
    jti: randomBytes(24).toString("hex"),
    exp: Date.now() + 59000,
    ...overrides,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("omat-ha-grant-v1"));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(payload)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};
async function send(
  port,
  { path = "/", headers = {}, method = "GET", data = "" } = {}
) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, headers: { host, ...headers } },
      (res) => {
        const chunks = [];
        res.on("data", (b) => chunks.push(b));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on("error", reject);
    req.end(data);
  });
}
test("grants are encrypted, host-bound, expiring and tamper-resistant", () => {
  const valid = ticket();
  assert.equal(decryptGrant(valid, key, host).deviceId, id);
  assert.throws(() => decryptGrant(valid, key, `other.${domain}`));
  assert.throws(() => decryptGrant(ticket({ exp: Date.now() - 1 }), key, host));
  const bytes = Buffer.from(valid, "base64url");
  bytes[20] ^= 1;
  assert.throws(() => decryptGrant(bytes.toString("base64url"), key, host));
  assert.equal(installationHost(host, domain), true);
  for (const value of [
    host + ":443",
    `${host}.evil.org`,
    `x.${host}`,
    "ha.example.org",
  ])
    assert.equal(installationHost(value, domain), false);
  assert.throws(() =>
    readConfig({
      HA_REMOTE_DOMAIN: domain,
      HA_REMOTE_GRANT_KEY: key.toString("hex"),
      HA_REMOTE_API_URL: "http://api.example.org/v1",
    })
  );
});
test("FRP plugin allows only the authenticated installation HTTP route", async () => {
  const config = { domain, api: "https://api.example.org/v1" };
  const user = { user: id, metas: { token: "c".repeat(64) } };
  const request = async () => ({
    ok: true,
    json: async () => ({ domain: host }),
  });
  const proxy = {
    user,
    proxy_type: "http",
    proxy_name: `${id}.home-assistant`,
    custom_domains: [host],
  };
  assert.equal(await tunnelPolicy("Login", user, config, request), true);
  assert.equal(await tunnelPolicy("NewProxy", proxy, config, request), true);
  for (const changes of [
    { proxy_type: "tcp" },
    { custom_domains: [`${"d".repeat(24)}.${domain}`] },
    { custom_domains: [host, "evil.org"] },
    { group: "shared" },
    { locations: ["/api"] },
    { host_header_rewrite: "evil" },
    { headers: { authorization: "injected" } },
  ]) {
    assert.equal(
      await tunnelPolicy("NewProxy", { ...proxy, ...changes }, config, request),
      false
    );
  }
  assert.equal(
    await tunnelPolicy("Ping", { user }, config, async () => ({ ok: false })),
    false
  );
  assert.equal(
    await tunnelPolicy("CloseProxy", { user }, config, request),
    false
  );
});
test("gateway streams binary HTTP and WebSockets, enforces sessions, strips credentials and handles revocation", async (t) => {
  let allowed = true;
  let receivedHeaders;
  const upstream = http.createServer((req, res) => {
    receivedHeaders = req.headers;
    res.setHeader("content-type", "application/octet-stream");
    res.setHeader("set-cookie", [
      "ha-cookie=ok; Path=/",
      "__Host-omat-ha=forged; Path=/",
    ]);
    req.pipe(res);
  });
  upstream.on("upgrade", (req, socket, head) => {
    const accept = createHash("sha1")
      .update(
        req.headers["sec-websocket-key"] +
          "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
      )
      .digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    if (head.length) socket.write(head);
    socket.on("data", (chunk) => socket.write(chunk));
    socket.on("error", () => {});
  });
  const upstreamPort = await listen(upstream);
  const config = {
    key,
    domain,
    api: "https://api.example.org/v1",
    origins: ["https://companion.example.org"],
    target: `http://127.0.0.1:${upstreamPort}`,
  };
  const { server, plugin } = createGateway(config, async () => ({
    ok: allowed,
    json: async () => ({ revision }),
  }));
  const port = await listen(server);
  t.after(() => {
    server.closeAllConnections();
    server.close();
    plugin.close();
    upstream.closeAllConnections();
    upstream.close();
  });
  assert.equal((await send(port)).status, 401);
  const directLaunch = await send(port, { path: "/_omat/launch" });
  assert.equal(directLaunch.status, 303);
  assert.equal(directLaunch.headers.location, config.origins[0]);
  assert.equal(
    (await send(port, { headers: { host: `x.${domain}` } })).status,
    404
  );
  const grant = ticket();
  const launch = (origin) =>
    send(port, {
      path: "/_omat/launch",
      method: "POST",
      headers: { origin },
      data: new URLSearchParams({ ticket: grant }).toString(),
    });
  assert.equal((await launch("https://evil.org")).status, 403);
  const results = await Promise.all([
    launch(config.origins[0]),
    launch(config.origins[0]),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [303, 400]);
  const session = results.find((r) => r.status === 303);
  assert.match(
    session.headers["set-cookie"][0],
    /Secure; HttpOnly; SameSite=Lax/
  );
  const cookie = session.headers["set-cookie"][0].split(";")[0];
  const reopen = await send(port, {
    path: "/_omat/launch",
    headers: { cookie },
  });
  assert.equal(reopen.status, 303);
  assert.equal(reopen.headers.location, "/");
  const data = randomBytes(1024 * 1024);
  const response = await send(port, {
    method: "POST",
    path: "/api/upload?name=test",
    data,
    headers: {
      cookie: `${cookie}; ha-cookie=ok`,
      authorization: "Bearer home-assistant-user",
      "x-forwarded-for": "spoofed",
      origin: `https://${host}`,
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, data);
  assert.equal(receivedHeaders.cookie, "ha-cookie=ok");
  assert.equal(receivedHeaders.authorization, "Bearer home-assistant-user");
  assert.equal(receivedHeaders["x-forwarded-for"], undefined);
  assert.equal(receivedHeaders["x-forwarded-proto"], "https");
  assert.deepEqual(response.headers["set-cookie"], ["ha-cookie=ok; Path=/"]);
  assert.equal(response.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(
    response.headers["referrer-policy"],
    "strict-origin-when-cross-origin"
  );
  assert.equal(
    (await send(port, { headers: { cookie, origin: "https://evil.org" } }))
      .status,
    403
  );
  assert.equal(
    (
      await send(port, {
        headers: { cookie, host: `${"d".repeat(24)}.${domain}` },
      })
    ).status,
    401
  );
  assert.equal(
    (
      await send(port, {
        path: "/service_worker.js",
        headers: { cookie, "service-worker": "script" },
      })
    ).status,
    404
  );
  const ws = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/api/websocket",
      headers: {
        host,
        cookie,
        origin: `https://${host}`,
        upgrade: "websocket",
        connection: "Upgrade",
        "sec-websocket-key": randomBytes(16).toString("base64"),
        "sec-websocket-version": "13",
      },
    });
    req.on("upgrade", (_res, socket) => resolve(socket));
    req.on("error", reject);
    req.end();
  });
  t.after(() => ws.destroy());
  const echoed = once(ws, "data");
  ws.write(Buffer.from([0x81, 0x02, 0x6f, 0x6b]));
  assert.deepEqual((await echoed)[0], Buffer.from([0x81, 0x02, 0x6f, 0x6b]));
  allowed = false;
  const closed = once(ws, "close");
  assert.equal((await send(port, { headers: { cookie } })).status, 401);
  await closed;
});
