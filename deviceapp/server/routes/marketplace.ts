import type { Application, Request, Response } from "express";
import { config } from "../config.js";
import { asyncHandler, HttpError, readRequestText } from "../http-utils.js";
import { addItemSchema, invokeSchema, responseSchema, validMarketplaceId } from "../../src/apps/marketplace/contract.js";

const endpoint = "/api/device-pairing/marketplace";

function deviceKey(request: Request, response: Response) {
  response.set("Cache-Control", "private, no-store");
  const key = request.get("x-device-key") || "";
  if (!/^avmk_[a-f0-9]{64}$/.test(key)) throw new HttpError("Invalid device credential", 401);
  return key;
}

async function invocationResult(upstream: globalThis.Response) {
  const reader = upstream.body?.getReader();
  if (!reader) throw new Error();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 17 * 1024) {
      await reader.cancel();
      throw new Error();
    }
    parts.push(chunk.value);
  }
  return responseSchema.parse(JSON.parse(Buffer.concat(parts).toString("utf8")));
}

// The Companion API verifies the key, current assignment and grants on every
// request. Never pass on browser cookies, server API keys or upstream redirects.
async function forward(response: Response, key: string, appId?: string, body?: string, operation: "actions" | "invoke" = "actions") {
  const base = config.memo.apiUrl.replace(/\/+$/, "");
  if (!base) throw new HttpError("Marketplace unavailable", 503);
  const suffix = appId ? "/" + encodeURIComponent(appId) + "/" + operation : "";
  try {
    const upstream = await fetch(base + "/marketplace/device" + suffix, {
      method: body ? "POST" : "GET",
      headers: {
        accept: "application/json",
        "x-device-key": key,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(operation === "invoke" ? 11_000 : 8_000),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      response.status(upstream.status).json({ error: "Marketplace request failed" });
      return;
    }
    const result = operation === "invoke" ? await invocationResult(upstream) : await upstream.json();
    response.json(result);
  } catch {
    throw new HttpError("Marketplace unavailable", 502);
  }
}

export function registerMarketplaceRoutes(app: Application) {
  app.get(endpoint, asyncHandler(async (request, response) => {
    await forward(response, deviceKey(request, response));
  }));

  for (const operation of ["actions", "invoke"] as const) {
    app.post(endpoint + "/:appId/" + operation, asyncHandler(async (request, response) => {
      const key = deviceKey(request, response);
      const id = request.params.appId;
      const invoke = operation === "invoke";
      if (typeof id !== "string" || !validMarketplaceId(id) || (invoke && !id.startsWith("community."))) {
        throw new HttpError("Invalid app", 400);
      }
      const raw = await readRequestText(request, invoke ? 14 * 1024 : 8 * 1024);
      let input: unknown;
      try {
        input = JSON.parse(raw);
      } catch {
        throw new HttpError("Invalid JSON", 400);
      }
      const action = (invoke ? invokeSchema : addItemSchema).safeParse(input);
      if (!action.success) throw new HttpError("Invalid app action", 400);
      await forward(response, key, id, JSON.stringify(action.data), operation);
    }));
  }
}
