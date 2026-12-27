import type { Application, Request } from "express";
import { config } from "../config.js";
import {
  HttpError,
  asyncHandler,
  readRequestText,
  streamUpstreamResponse,
} from "../http-utils.js";

const PAIRING_ID_PATTERN = /^[a-f0-9]{32}$/;
const PAIRING_SECRET_PATTERN = /^[a-f0-9]{64}$/;
const DEVICE_KEY_PATTERN = /^avmk_[a-f0-9]{64}$/;
const HARDWARE_ID_PATTERN = /^[A-Za-z0-9._:-]{3,128}$/;
const PHOTO_HUNT_TASKS = new Set(["red", "soft", "holiday", "sound"]);
const PHOTO_HUNT_STATUSES = new Set(["active", "completed"]);
const ROUTINE_KINDS = new Set(["check_in", "routine"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ROUTINE_OPTION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

function memoDeviceUrl(path: string): string {
  const baseUrl = config.memo.apiUrl.replace(/\/+$/, "");
  if (!baseUrl) {
    throw new HttpError("MEMO_API_URL is not configured", 503);
  }
  return `${baseUrl}/devices${path}`;
}

function memoTelephonyUrl(path: string): string {
  const baseUrl = config.memo.apiUrl.replace(/\/+$/, "");
  if (!baseUrl) throw new HttpError("MEMO_API_URL is not configured", 503);
  return `${baseUrl}/telephony${path}`;
}

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError("Invalid request body", 400);
  }
  return value as Record<string, unknown>;
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return objectBody(JSON.parse(await readRequestText(request, 16_384)));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError("Invalid JSON body", 400);
  }
}

async function forwardJson(
  url: string,
  body: Record<string, unknown> | undefined,
  headers?: Record<string, string>,
  method?: "GET" | "POST" | "DELETE",
): Promise<globalThis.Response> {
  try {
    return await fetch(url, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        accept: "application/json",
        // Node fetch transparently decompresses response bodies while retaining
        // the upstream Content-Encoding header. This route streams headers and
        // body to the browser, so request an identity body to keep them aligned.
        "accept-encoding": "identity",
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Device pairing request failed", error);
    throw new HttpError("Pairing service is unavailable", 502);
  }
}

/** Public, narrowly scoped bridge used before the device owns a credential. */
export function registerDevicePairingRoutes(app: Application): void {
  for (const endpoint of ["document-scans", "document-reading"]) {
    app.post(`/api/device-pairing/${endpoint}`, asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device credential", 401);
      const body = await readRequestText(request, 8_500_000);
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(memoDeviceUrl(`/${endpoint}`), {
          method: "POST", headers: { "content-type": "application/json", "x-device-key": deviceKey, "accept-encoding": "identity" },
          body, signal: AbortSignal.timeout(60_000),
        });
      } catch { throw new HttpError("Document service is unavailable", 502); }
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }));
  }
  app.post("/api/device-pairing/calendar-receipts", asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
    const body = await readRequestText(request, 48_000);
    let parsed: Record<string, unknown>;
    try {
      parsed = objectBody(JSON.parse(body));
    } catch {
      throw new HttpError("Invalid calendar confirmation", 400);
    }
    const upstream = await forwardJson(memoDeviceUrl("/calendar-receipts"), parsed, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "no-store");
    await streamUpstreamResponse(upstream, response);
  }));
  app.get(["/api/device-pairing/stories", "/api/device-pairing/stories/:storyId"], asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
    const id = request.params.storyId;
    if (id && (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id))) throw new HttpError("Invalid story", 400);
    const upstream = await forwardJson(memoDeviceUrl(id ? `/stories/${id}` : "/stories"), undefined, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "private, no-store");
    await streamUpstreamResponse(upstream, response);
  }));
  app.get("/api/device-pairing/video-greetings/:id", asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device credential", 401);
    const id = request.params.id;
    if (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id)) throw new HttpError("Invalid greeting", 400);
    const upstream = await forwardJson(memoDeviceUrl(`/video-greetings/${id}`), undefined, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "private, no-store");
    await streamUpstreamResponse(upstream, response);
  }));
  app.get("/api/device-pairing/mailbox", asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
    const upstream = await forwardJson(memoDeviceUrl("/mailbox"), undefined, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "private, no-store");
    await streamUpstreamResponse(upstream, response);
  }));

  app.post("/api/device-pairing/mailbox/media/:entryId/reply", asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
    const { entryId } = request.params;
    if (typeof entryId !== "string" || !/^[a-f0-9]{24}$/i.test(entryId)) throw new HttpError("Invalid photo", 400);
    const raw = await readRequestText(request, 66000);
    let body: Record<string, unknown>;
    try { body = objectBody(JSON.parse(raw)); }
    catch { throw new HttpError("Invalid reply", 400); }
    const upstream = await forwardJson(memoDeviceUrl(`/mailbox/media/${entryId}/reply`), body, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "no-store");
    await streamUpstreamResponse(upstream, response);
  }));

  app.post("/api/device-pairing/mailbox/:kind/:entryId/opened", asyncHandler(async (request, response) => {
    const deviceKey = request.get("x-device-key") || "";
    if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
    const { kind, entryId } = request.params;
    if (typeof kind !== "string" || typeof entryId !== "string" || !["media", "text"].includes(kind) || !/^[a-f\d]{24}$/i.test(entryId)) {
      throw new HttpError("Invalid message", 400);
    }
    const upstream = await forwardJson(memoDeviceUrl(`/mailbox/${kind}/${entryId}/opened`), {}, { "x-device-key": deviceKey });
    response.setHeader("cache-control", "no-store");
    await streamUpstreamResponse(upstream, response);
  }));

  app.post(
    "/api/device-pairing/start",
    asyncHandler(async (request, response) => {
      const body = await jsonBody(request);
      const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!HARDWARE_ID_PATTERN.test(deviceId)) {
        throw new HttpError("Invalid device ID", 400);
      }
      if (name.length > 120) throw new HttpError("Device name is too long", 400);

      const upstream = await forwardJson(memoDeviceUrl("/pair"), {
        deviceId,
        ...(name ? { name } : {}),
      });
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  for (const method of ["get", "post"] as const) {
    app[method]("/api/device-pairing/callback", asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
      const body = method === "post" ? await jsonBody(request) : undefined;
      const upstream = await forwardJson(memoDeviceUrl("/callback"), body, { "x-device-key": deviceKey });
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }));
  }

  app.get(
    "/api/device-pairing/telephony/token",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const upstream = await forwardJson(
        memoTelephonyUrl("/device/token"),
        undefined,
        { "x-device-key": deviceKey },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.post(
    "/api/device-pairing/telephony/calls",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const body = await jsonBody(request);
      const contactId = typeof body.contactId === "string" ? body.contactId : "";
      if (!UUID_PATTERN.test(contactId)) {
        throw new HttpError("Invalid phone contact", 400);
      }
      const upstream = await forwardJson(
        memoTelephonyUrl("/device/calls"),
        { contactId },
        { "x-device-key": deviceKey },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.delete(
    "/api/device-pairing/telephony/calls/:callId",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      const callIdValue = request.params.callId;
      const callId = Array.isArray(callIdValue) ? callIdValue[0] || "" : callIdValue;
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      if (!UUID_PATTERN.test(callId)) throw new HttpError("Invalid phone call", 400);
      const upstream = await forwardJson(
        memoTelephonyUrl(`/device/calls/${encodeURIComponent(callId)}`),
        undefined,
        { "x-device-key": deviceKey },
        "DELETE",
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.post(
    "/api/device-pairing/:pairingId/exchange",
    asyncHandler(async (request, response) => {
      const pairingIdValue = request.params.pairingId;
      const pairingId = Array.isArray(pairingIdValue)
        ? pairingIdValue[0] || ""
        : pairingIdValue;
      if (!PAIRING_ID_PATTERN.test(pairingId)) {
        throw new HttpError("Invalid pairing ID", 400);
      }
      const body = await jsonBody(request);
      const pairingSecret =
        typeof body.pairingSecret === "string" ? body.pairingSecret : "";
      if (!PAIRING_SECRET_PATTERN.test(pairingSecret)) {
        throw new HttpError("Invalid pairing secret", 400);
      }

      const upstream = await forwardJson(
        memoDeviceUrl(`/pair/${pairingId}/exchange`),
        { pairingSecret },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.get(
    "/api/device-pairing/me",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const upstream = await forwardJson(memoDeviceUrl("/me"), undefined, {
        "x-device-key": deviceKey,
      });
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.get(
    "/api/device-pairing/official-warnings",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const upstream = await forwardJson(
        memoDeviceUrl("/official-warnings"),
        undefined,
        { "x-device-key": deviceKey },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.get(
    "/api/device-pairing/everyday/:feature",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) throw new HttpError("Invalid device key", 401);
      const feature = String(request.params.feature);
      if (!["tv-guide", "departures", "meal-plan", "kitchen", "instructions"].includes(feature)) {
        throw new HttpError("Unknown feature", 404);
      }
      const upstream = await forwardJson(memoDeviceUrl("/everyday/" + feature), undefined, {
        "x-device-key": deviceKey,
      });
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.get(
    "/api/device-pairing/news",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const upstream = await forwardJson(memoDeviceUrl("/news"), undefined, {
        "x-device-key": deviceKey,
      });
      response.setHeader("cache-control", "private, max-age=300");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.post(
    "/api/device-pairing/photo-hunt",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const body = await jsonBody(request);
      const taskId = typeof body.taskId === "string" ? body.taskId : "";
      const status = typeof body.status === "string" ? body.status : "";
      if (!PHOTO_HUNT_TASKS.has(taskId) || !PHOTO_HUNT_STATUSES.has(status)) {
        throw new HttpError("Invalid photo hunt update", 400);
      }
      const upstream = await forwardJson(
        memoDeviceUrl("/photo-hunt"),
        { taskId, status },
        { "x-device-key": deviceKey },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

  app.post(
    "/api/device-pairing/daily-routine-responses",
    asyncHandler(async (request, response) => {
      const deviceKey = request.get("x-device-key") || "";
      if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new HttpError("Invalid device key", 401);
      }
      const body = await jsonBody(request);
      const routineId = typeof body.routineId === "string" ? body.routineId.trim().toLowerCase() : "";
      const kind = typeof body.kind === "string" ? body.kind : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const occurrenceDate = typeof body.occurrenceDate === "string" ? body.occurrenceDate : "";
      const scheduledTime = typeof body.scheduledTime === "string" ? body.scheduledTime : "";
      const timeZone = body.timeZone === null ? null : typeof body.timeZone === "string" ? body.timeZone.trim() : "";
      const respondedAt = typeof body.respondedAt === "string" ? body.respondedAt : "";
      const responseValue = objectBody(body.response);
      const optionId = typeof responseValue.id === "string" ? responseValue.id.trim().toLowerCase() : "";
      const optionLabel = typeof responseValue.label === "string" ? responseValue.label.trim() : "";

      if (
        !UUID_PATTERN.test(routineId) ||
        !ROUTINE_KINDS.has(kind) ||
        !title ||
        title.length > 120 ||
        !prompt ||
        prompt.length > 320 ||
        !LOCAL_DATE_PATTERN.test(occurrenceDate) ||
        !LOCAL_TIME_PATTERN.test(scheduledTime) ||
        (timeZone !== null && (!timeZone || timeZone.length > 64)) ||
        !Number.isFinite(Date.parse(respondedAt)) ||
        !ROUTINE_OPTION_ID_PATTERN.test(optionId) ||
        !optionLabel ||
        optionLabel.length > 80
      ) {
        throw new HttpError("Invalid daily routine response", 400);
      }

      const upstream = await forwardJson(
        memoDeviceUrl("/daily-routine-responses"),
        {
          routineId,
          kind,
          title,
          prompt,
          occurrenceDate,
          scheduledTime,
          timeZone,
          response: { id: optionId, label: optionLabel },
          respondedAt: new Date(respondedAt).toISOString(),
        },
        { "x-device-key": deviceKey },
      );
      response.setHeader("cache-control", "no-store");
      await streamUpstreamResponse(upstream, response);
    }),
  );

}
