import http from "node:http";
import { createDecipheriv, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import httpProxy from "http-proxy";

const COOKIE = "__Host-omat-ha";
const SESSION_MS = 15 * 60_000;
export function readConfig(env = process.env) {
  const domain = env.HA_REMOTE_DOMAIN || "";
  const secret = env.HA_REMOTE_GRANT_KEY || "";
  if (
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ||
    !/^[a-f0-9]{64}$/.test(secret)
  )
    throw Error("Invalid HA_REMOTE_DOMAIN / HA_REMOTE_GRANT_KEY");
  const api = new URL(env.HA_REMOTE_API_URL);
  if (
    api.protocol !== "https:" ||
    api.username ||
    api.password ||
    api.search ||
    api.hash
  )
    throw Error("HA_REMOTE_API_URL must be HTTPS");
  const origins = (env.HA_REMOTE_COMPANION_ORIGINS || "")
    .split(",")
    .filter(Boolean);
  if (
    !origins.length ||
    origins.some(
      (origin) =>
        new URL(origin).origin !== origin || !origin.startsWith("https://")
    )
  )
    throw Error("HTTPS companion origins required");
  return {
    domain,
    key: Buffer.from(secret, "hex"),
    api: api.href.replace(/\/$/, ""),
    origins,
    target: env.HA_REMOTE_FRP_URL || "http://frps:8080",
  };
}
export function decryptGrant(ticket, key, host, now = Date.now()) {
  if (
    typeof ticket !== "string" ||
    ticket.length > 32768 ||
    !/^[\w-]+$/.test(ticket)
  )
    throw Error("Invalid ticket");
  const data = Buffer.from(ticket, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from("omat-ha-grant-v1"));
  decipher.setAuthTag(data.subarray(-16));
  const grant = JSON.parse(
    Buffer.concat([
      decipher.update(data.subarray(12, -16)),
      decipher.final(),
    ]).toString()
  );
  if (
    grant.host !== host ||
    !/^[a-f0-9]{24}$/.test(grant.deviceId) ||
    !host.startsWith(`${grant.deviceId}.`) ||
    !/^[a-f0-9]{48}$/.test(grant.jti) ||
    !/^[a-f0-9]{64}$/.test(grant.revision) ||
    !/^Bearer \S+$/i.test(grant.authorization) ||
    !Number.isFinite(grant.exp) ||
    grant.exp <= now ||
    grant.exp > now + 60_000
  )
    throw Error("Expired or invalid ticket");
  return grant;
}
async function body(req, limit = 40000) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Error("Request too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
export function installationHost(host, domain) {
  return (
    typeof host === "string" &&
    host.endsWith(`.${domain}`) &&
    /^[a-f0-9]{24}$/.test(host.slice(0, -(domain.length + 1)))
  );
}
function reject(res, status, message) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
  });
  res.end(message);
}
export async function tunnelPolicy(op, content, config, request = fetch) {
  if (!["Login", "NewProxy", "Ping", "NewWorkConn"].includes(op)) return false;
  const user = op === "Login" ? content : content?.user;
  if (
    !/^[a-f0-9]{24}$/.test(user?.user) ||
    !/^[a-f0-9]{64}$/.test(user?.metas?.token)
  )
    return false;
  const response = await request(
    `${config.api}/home-assistant/tunnel/authorize`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-ha-tunnel-key": user.metas.token,
      },
      body: JSON.stringify({ deviceId: user.user }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    }
  );
  if (!response.ok) return false;
  const { domain } = await response.json();
  if (domain !== `${user.user}.${config.domain}`) return false;
  if (op !== "NewProxy") return true;
  // No alternate routes, shared proxy groups, host rewrites, or arbitrary TCP ports.
  return (
    content.proxy_type === "http" &&
    content.proxy_name === `${user.user}.home-assistant` &&
    JSON.stringify(content.custom_domains) === JSON.stringify([domain]) &&
    !content.subdomain &&
    !content.group &&
    !content.host_header_rewrite &&
    !content.http_user &&
    !content.http_pwd &&
    !content.locations?.length &&
    !Object.keys(content.headers || {}).length
  );
}
export function createGateway(config, request = fetch) {
  const sessions = new Map();
  const usedTickets = new Map();
  const active = new Map();
  const proxy = httpProxy.createProxyServer({
    target: config.target,
    ws: true,
    xfwd: false,
  });
  proxy.on("error", (_error, _req, res) => {
    if (typeof res.writeHead === "function" && !res.headersSent)
      reject(
        res,
        502,
        "Home Assistant ist nicht erreichbar. Bitte Tunnel und Home Assistant prüfen und erneut öffnen."
      );
    else res.destroy();
  });
  proxy.on("proxyReqWs", (upstreamRequest, _req, downstream) => {
    upstreamRequest.once("upgrade", (_response, upstream) => {
      downstream.once("close", () => upstream.destroy());
      upstream.once("close", () => downstream.destroy());
    });
  });
  proxy.on("proxyReq", (upstreamRequest, _req, downstream) => {
    downstream.once("close", () => upstreamRequest.destroy());
  });
  // HA cookies must never override the gateway's authorization cookie.
  proxy.on("proxyRes", (upstream) => {
    if (upstream.headers["set-cookie"])
      upstream.headers["set-cookie"] = upstream.headers["set-cookie"].filter(
        (value) => !value.startsWith(`${COOKIE}=`)
      );
    upstream.headers["cache-control"] = "no-store";
    upstream.headers["referrer-policy"] = "strict-origin-when-cross-origin";
    // HA OS add-ons use same-origin ingress frames. Keep those working.
    upstream.headers["x-frame-options"] = "SAMEORIGIN";
  });
  async function authorized(session) {
    if (!session || session.until <= Date.now()) return false;
    try {
      const response = await request(
        `${config.api}/home-assistant/${session.deviceId}/authorize`,
        {
          headers: { authorization: session.authorization },
          signal: AbortSignal.timeout(5000),
          redirect: "error",
        }
      );
      return (
        response.ok && (await response.json()).revision === session.revision
      );
    } catch {
      return false;
    }
  }
  function sessionFor(req) {
    const id = (req.headers.cookie || "")
      .split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    const session = sessions.get(id);
    return session?.host === req.headers.host ? { id, session } : {};
  }
  function prepare(req) {
    for (const name of Object.keys(req.headers)) {
      if (
        name.startsWith("x-forwarded-") ||
        [
          "forwarded",
          "x-real-ip",
          "x-device-key",
          "x-api-key",
          "x-ha-tunnel-key",
        ].includes(name)
      )
        delete req.headers[name];
    }
    req.headers.cookie = (req.headers.cookie || "")
      .split(";")
      .filter((v) => !v.trim().startsWith(`${COOKIE}=`))
      .join(";");
    req.headers["x-forwarded-proto"] = "https";
    req.headers["x-forwarded-host"] = req.headers.host;
  }
  function track(id, stream) {
    if (!active.has(id)) active.set(id, new Set());
    active.get(id).add(stream);
    stream.once("close", () => {
      active.get(id)?.delete(stream);
      if (!active.get(id)?.size) active.delete(id);
    });
  }
  function revoke(id) {
    sessions.delete(id);
    for (const stream of active.get(id) || []) stream.destroy();
    active.delete(id);
  }
  const server = http.createServer(async (req, res) => {
    try {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      const host = req.headers.host;
      if (!installationHost(host, config.domain)) {
        reject(res, 404, "Unbekannte Installation.");
        return;
      }
      if (req.url === "/_omat/launch" && req.method === "POST") {
        if (!config.origins.includes(req.headers.origin)) {
          reject(res, 403, "Bitte aus der Companion App öffnen.");
          return;
        }
        const grant = decryptGrant(
          new URLSearchParams(await body(req)).get("ticket"),
          config.key,
          host
        );
        if (usedTickets.has(grant.jti) || sessions.size >= 5000)
          throw Error("Ticket already used or capacity reached");
        // Consume before asynchronous authorization to prevent concurrent replays.
        usedTickets.set(grant.jti, grant.exp);
        const session = { ...grant, until: Date.now() + SESSION_MS };
        if (!(await authorized(session))) {
          reject(
            res,
            403,
            "Zugriff abgelaufen oder entzogen. Bitte in der Companion App erneut öffnen."
          );
          return;
        }
        const id = randomBytes(32).toString("hex");
        sessions.set(id, session);
        res.writeHead(303, {
          location: "/",
          "set-cookie": `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${
            SESSION_MS / 1000
          }`,
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        });
        res.end();
        return;
      }
      if (req.headers.origin && req.headers.origin !== `https://${host}`) {
        reject(res, 403, "Origin nicht erlaubt.");
        return;
      }
      const { id, session } = sessionFor(req);
      // A copied launch URL has no POST ticket. Return to Companion when there
      // is no session; never forward this gateway-only path to Home Assistant.
      if (req.url === "/_omat/launch" && req.method === "GET") {
        const valid = await authorized(session);
        if (!valid && id) revoke(id);
        res.writeHead(303, {
          location: valid ? "/" : config.origins[0],
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        });
        res.end();
        return;
      }
      if (!(await authorized(session))) {
        if (id) revoke(id);
        reject(
          res,
          401,
          "Bitte Home Assistant in der Companion App erneut öffnen."
        );
        return;
      }
      if (req.url === "/_omat/logout" && req.method === "POST") {
        revoke(id);
        res.setHeader(
          "set-cookie",
          `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`
        );
        reject(res, 200, "Fernzugriff beendet.");
        return;
      }
      // Do not let a HA service worker cache authenticated content or intercept future launch requests.
      if (req.headers["service-worker"] === "script") {
        reject(res, 404, "Service worker disabled for remote access");
        return;
      }
      if (!req.url.startsWith("/") || req.url.startsWith("//")) {
        reject(res, 400, "Ungültiger Pfad.");
        return;
      }
      prepare(req);
      track(id, res);
      proxy.web(req, res);
    } catch {
      if (!res.headersSent)
        reject(
          res,
          400,
          "Zugang ungültig. Bitte in der Companion App erneut öffnen."
        );
      else res.destroy();
    }
  });
  server.on("upgrade", async (req, socket, head) => {
    socket.on("error", () => {});
    try {
      const { id, session } = sessionFor(req);
      if (
        !installationHost(req.headers.host, config.domain) ||
        req.headers.origin !== `https://${req.headers.host}` ||
        !(await authorized(session))
      ) {
        socket.destroy();
        return;
      }
      prepare(req);
      track(id, socket);
      proxy.ws(req, socket, head);
    } catch {
      socket.destroy();
    }
  });
  let sweeping = false;
  const sweep = setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const [jti, exp] of usedTickets)
        if (exp < Date.now()) usedTickets.delete(jti);
      await Promise.all(
        [...sessions].map(async ([id, session]) => {
          if (!(await authorized(session))) revoke(id);
        })
      );
    } finally {
      sweeping = false;
    }
  }, 30_000);
  sweep.unref();
  server.once("close", () => {
    clearInterval(sweep);
    for (const id of sessions.keys()) revoke(id);
    proxy.close();
  });
  const plugin = http.createServer(async (req, res) => {
    let allowed = false;
    let replacement;
    try {
      if (req.method === "POST" && req.url.startsWith("/frp?")) {
        const op = new URL(req.url, "http://internal").searchParams.get("op");
        const content = JSON.parse(await body(req)).content;
        allowed = await tunnelPolicy(op, content, config, request);
        // FRP derives the scheme from its internal HTTP hop. Restore the public
        // HTTPS scheme after that rewrite, using a server-owned header only.
        if (allowed && op === "NewProxy")
          replacement = {
            ...content,
            headers: { "X-Forwarded-Proto": "https" },
          };
      }
    } catch {
      /* Fail closed without logging credentials. */
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify(
        allowed
          ? replacement
            ? { reject: false, unchange: false, content: replacement }
            : { reject: false, unchange: true }
          : { reject: true, reject_reason: "Tunnel authorization denied" }
      )
    );
  });
  return { server, plugin };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, plugin } = createGateway(readConfig());
  server.listen(8080, "0.0.0.0");
  plugin.listen(8091, "0.0.0.0");
  const shutdown = () => {
    server.close();
    plugin.close();
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
