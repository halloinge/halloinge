import type { RequestHandler } from "express";
import { config } from "./config.js";

const objectId = /^[a-f0-9]{24}$/;
const deviceRoutes = [
  /^\/(?:analyzevideo|yolo|mediapipe|weather)$/,
  /^\/ai\/(?:realtime-session|log\/[a-f0-9]{24})$/,
  /^\/wifi\/(?:networks|connect)$/,
  /^\/(?:movement-coach|guide|documents)\/speech$/,
  /^\/medication-station\/(?:config|packages)$/,
  /^\/proxy\/calendars(?:\/[a-f0-9]{24})?$/,
  /^\/proxy\/devices$/,
  /^\/proxy\/devices\/ledlight\/[a-f0-9]{24}$/,
  /^\/proxy\/devices\/photos(?:\/[a-f0-9]{24})?$/,
  /^\/proxy\/devices\/intake-background(?:\/image)?$/,
  /^\/proxy\/devices\/medication-intakes(?:\/[a-f0-9]{64})?$/,
];

// Only the paired device scope can authorize protected companion operations.
// Check on every request so a revocation takes effect without a restart.
export const requireDeviceSession: RequestHandler = async (request, response, next) => {
  response.setHeader("cache-control", "no-store");
  const key = request.get("x-device-key") || "";
  if (!/^avmk_[a-f0-9]{64}$/.test(key)) {
    response.status(401).json({ error: "Device credential required" });
    return;
  }
  if (!deviceRoutes.some(route => route.test(request.path))) {
    response.status(403).json({ error: "Unavailable for devices" });
    return;
  }
  try {
    const upstream = await fetch(config.memo.apiUrl.replace(/\/+$/, "") + "/devices/session", {
      headers: { "x-device-key": key, accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (upstream.status !== 200) {
      await upstream.body?.cancel();
      const status = [401, 403].includes(upstream.status) ? upstream.status : 503;
      response.status(status).json({ error: "Device verification failed" });
      return;
    }
    const session = await upstream.json() as { id?: string; organization?: string; patient?: string };
    if (![session.id, session.organization, session.patient].every(value =>
      typeof value === "string" && objectId.test(value)) ||
      (request.path.startsWith("/ai/log/") && request.path !== "/ai/log/" + session.id)) {
      response.status(403).json({ error: "Device assignment required" });
      return;
    }
    response.locals.deviceSession = session;
  } catch {
    response.status(503).json({ error: "Device verification unavailable" });
    return;
  }
  next();
};
