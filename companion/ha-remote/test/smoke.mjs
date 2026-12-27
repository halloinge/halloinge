// Builds must exist: omat-ha-{gateway,frps,frpc}:test. All resources are isolated and removed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, createCipheriv } from "node:crypto";
import http from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = mkdtempSync(`${tmpdir()}/omat-ha-smoke-`);
const prefix = `omat-ha-smoke-${process.pid}`;
const containers = [];
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const id = "a".repeat(24),
  host = `${id}.ha.example.org`,
  secret = randomBytes(32);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function send(port, path, headers = {}, data = "") {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: data.length ? "POST" : "GET",
        headers: { host, ...headers },
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.setTimeout(10000, () => req.destroy(Error("timeout")));
    req.on("error", reject);
    req.end(data);
  });
}
function run(name, options, image, command = []) {
  const full = `${prefix}-${name}`;
  containers.push(full);
  return docker(
    "run",
    "-d",
    "--name",
    full,
    "--network",
    prefix,
    "--network-alias",
    name,
    ...options,
    image,
    ...command
  );
}
try {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=tunnel.example.org",
      "-addext",
      "subjectAltName=DNS:tunnel.example.org,DNS:api.example.org",
      "-keyout",
      `${fixture}/key.pem`,
      "-out",
      `${fixture}/cert.pem`,
    ],
    { stdio: "ignore" }
  );
  copyFileSync(`${root}/test/upstream.mjs`, `${fixture}/upstream.mjs`);
  docker("network", "create", prefix);
  run(
    "upstream",
    ["--network-alias", "api.example.org", "-v", `${fixture}:/fixture:ro`],
    "node:24-alpine",
    ["node", "/fixture/upstream.mjs"]
  );
  run(
    "gateway",
    [
      "-p",
      "127.0.0.1::8080",
      "-v",
      `${fixture}:/fixture:ro`,
      "-e",
      `HA_REMOTE_DOMAIN=ha.example.org`,
      "-e",
      `HA_REMOTE_GRANT_KEY=${secret.toString("hex")}`,
      "-e",
      "HA_REMOTE_API_URL=https://api.example.org:8443/v1",
      "-e",
      "HA_REMOTE_COMPANION_ORIGINS=https://companion.example.org",
      "-e",
      "NODE_EXTRA_CA_CERTS=/fixture/cert.pem",
    ],
    "omat-ha-gateway:test"
  );
  const port = Number(
    docker("port", `${prefix}-gateway`, "8080").split(":").at(-1)
  );
  // Use the production server config; only TLS file locations are mounted under the expected names.
  copyFileSync(`${fixture}/cert.pem`, `${fixture}/fullchain.pem`);
  copyFileSync(`${fixture}/key.pem`, `${fixture}/privkey.pem`);
  writeFileSync(`${fixture}/bundle.json`, JSON.stringify({cert: readFileSync(`${fixture}/cert.pem`, "utf8"), key: readFileSync(`${fixture}/key.pem`, "utf8")}));
  run(
    "frps",
    ["--network-alias", "tunnel.example.org", "-v", `${fixture}:/run/tls:ro`],
    "omat-ha-frps:test"
  );
  run(
    "frpc",
    [
      "-v",
      `${fixture}/cert.pem:/etc/ssl/certs/ca-certificates.crt:ro`,
      "-e",
      `HA_REMOTE_DEVICE_ID=${id}`,
      "-e",
      `HA_REMOTE_TUNNEL_KEY=${"d".repeat(64)}`,
      "-e",
      "HA_REMOTE_SERVER=tunnel.example.org",
      "-e",
      "HA_REMOTE_DOMAIN=ha.example.org",
      "-e",
      "HA_REMOTE_LOCAL_HOST=upstream",
    ],
    "omat-ha-frpc:test"
  );
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    await sleep(1000);
    try {
      const check = docker(
        "exec",
        `${prefix}-gateway`,
        "node",
        "-e",
        `require('http').get({hostname:'frps',port:8080,path:'/healthz',headers:{host:'${host}'}},r=>{let b='';r.on('data',c=>b+=c);r.on('end',()=>console.log(r.statusCode,b))})`
      );
      if (check === "200 ok") {
        ready = true;
        break;
      }
    } catch {
      /* Startup retry. */
    }
  }
  assert.ok(ready, "Real FRP tunnel must become ready");
  assert.equal((await send(port, "/")).status, 401);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from("omat-ha-grant-v1"));
  const payload = {
    deviceId: id,
    host,
    revision: "b".repeat(64),
    authorization: "Bearer smoke-caretaker",
    exp: Date.now() + 59000,
    jti: randomBytes(24).toString("hex"),
  };
  const ticket = Buffer.concat([
    iv,
    cipher.update(JSON.stringify(payload)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
  const launch = await send(
    port,
    "/_omat/launch",
    { origin: "https://companion.example.org" },
    new URLSearchParams({ ticket }).toString()
  );
  assert.equal(launch.status, 303);
  const cookie = launch.headers["set-cookie"][0].split(";")[0];
  const binary = randomBytes(1024 * 1024);
  const result = await send(
    port,
    "/api/upload",
    { cookie, origin: `https://${host}` },
    binary
  );
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, binary);
  assert.equal(result.headers["x-test-forwarded-proto"], "https");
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
    req.on("response", (res) => reject(Error(`WS status ${res.statusCode}`)));
    req.on("error", reject);
    req.end();
  });
  const echoed = once(ws, "data");
  const frame = Buffer.from([0x81, 0x02, 0x6f, 0x6b]);
  ws.write(frame);
  assert.deepEqual((await echoed)[0], frame);
  writeFileSync(`${fixture}/revoked`, "revoked");
  const closed = once(ws, "close");
  assert.equal((await send(port, "/", { cookie })).status, 401);
  await closed;
  console.log(
    "PASS: real FRP TLS tunnel, plugin authorization, binary HTTP, WebSocket relay and active-session revocation"
  );
} catch (error) {
  // Fixtures contain only generated test credentials. Avoid verbose FRP metadata logs regardless.
  for (const name of containers) {
    try {
      console.error(name, docker("logs", "--tail", "8", name));
    } catch {}
  }
  throw error;
} finally {
  for (const name of containers.reverse()) {
    try {
      docker("rm", "-f", name);
    } catch {}
  }
  try {
    docker("network", "rm", prefix);
  } catch {}
  rmSync(fixture, { recursive: true, force: true });
}
