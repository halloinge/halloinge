// Test-only stand-ins. Never used in a deployment image.
import http from "node:http";
import https from "node:https";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const id = "a".repeat(24);
const revision = "b".repeat(64);
https
  .createServer(
    {
      key: readFileSync("/fixture/key.pem"),
      cert: readFileSync("/fixture/cert.pem"),
    },
    async (req, res) => {
      const data = [];
      for await (const chunk of req) data.push(chunk);
      const revoked = existsSync("/fixture/revoked");
      const tunnel =
        req.url === "/v1/home-assistant/tunnel/authorize" &&
        req.headers["x-ha-tunnel-key"] === "d".repeat(64) &&
        JSON.parse(Buffer.concat(data)).deviceId === id;
      const user =
        req.url === `/v1/home-assistant/${id}/authorize` &&
        req.headers.authorization === "Bearer smoke-caretaker";
      res.writeHead(!revoked && (tunnel || user) ? 200 : 403, {
        "content-type": "application/json",
      });
      res.end(
        JSON.stringify(
          tunnel ? { domain: `${id}.ha.example.org` } : { revision }
        )
      );
    }
  )
  .listen(8443);
const ha = http.createServer((req, res) => {
  if (req.url === "/healthz") {
    res.end("ok");
    return;
  }
  res.setHeader(
    "x-test-forwarded-proto",
    req.headers["x-forwarded-proto"] || "missing"
  );
  res.setHeader("content-type", "application/octet-stream");
  req.pipe(res);
});
ha.on("upgrade", (req, socket, head) => {
  const key = createHash("sha1")
    .update(
      req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
    )
    .digest("base64");
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`
  );
  if (head.length) socket.write(head);
  socket.on("data", (chunk) => socket.write(chunk));
  socket.on("error", () => {});
});
ha.listen(8123);
