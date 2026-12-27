import type { Application } from "express";
import { config } from "../config.js";
import { asyncHandler, HttpError, readRequestText } from "../http-utils.js";
import {
  createHomeAssistantClient,
  HOME_ASSISTANT_ACTIONS,
  type HomeAssistantAction,
} from "../services/home-assistant.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readAction(value: unknown): HomeAssistantAction | null {
  return typeof value === "string" &&
    (HOME_ASSISTANT_ACTIONS as readonly string[]).includes(value)
    ? (value as HomeAssistantAction)
    : null;
}

const client = createHomeAssistantClient(config.homeAssistant);

function sendHomeAssistantError(
  response: import("express").Response,
  error: unknown,
) {
  if (error instanceof HttpError) {
    response.status(error.status).json({
      error: error.message,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
    return;
  }
  throw error;
}

export function registerHomeAssistantRoutes(app: Application): void {
  app.get(
    "/api/home-assistant",
    asyncHandler(async (_request, response) => {
      response.setHeader("cache-control", "no-store");
      try {
        response.json(await client.snapshot());
      } catch (error) {
        sendHomeAssistantError(response, error);
      }
    }),
  );

  app.post(
    "/api/home-assistant/action",
    asyncHandler(async (request, response) => {
      let body: unknown;
      try {
        body = JSON.parse(await readRequestText(request, 4 * 1024));
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError("Ungültige Home-Assistant-Anfrage.", 400);
      }
      if (!isRecord(body) || Object.keys(body).some((key) => !["entityId", "action"].includes(key))) {
        throw new HttpError("Ungültige Home-Assistant-Anfrage.", 400);
      }
      const entityId =
        typeof body.entityId === "string" ? body.entityId.trim() : "";
      const action = readAction(body.action);
      if (!entityId || !action) {
        throw new HttpError("Gerät oder Aktion fehlt.", 400);
      }
      try {
        const result = await client.execute(entityId, action);
        response.setHeader("cache-control", "no-store");
        response.json(result);
      } catch (error) {
        sendHomeAssistantError(response, error);
      }
    }),
  );

  app.all(
    [/^\/api\/home-assistant$/, /^\/api\/home-assistant\/action$/],
    (_request, response) => response.status(405).end(),
  );
}
