import { registerDocumentSpeechRoutes } from "./routes/document-speech.js";
import { registerGuideSpeechRoutes } from "./routes/guide-speech.js";
import path from "node:path";
import express, { type Application, type ErrorRequestHandler } from "express";
import {
  handleAuthenticationError,
  installAuthentication,
  isAuthProtocolPath,
  registerProfileRoute,
  requireAiApiAccess,
  requireAiPageAccess,
} from "./auth.js";
import { config } from "./config.js";
import { registerMedicationStationRoutes } from "./routes/medication-station.js";
import { registerApiRoutes } from "./routes/api.js";
import { registerDevicePairingRoutes } from "./routes/device-pairing.js";
import { registerMarketplaceRoutes } from "./routes/marketplace.js";
import { registerSpotifyRoutes } from "./routes/spotify.js";
import { registerHomeAssistantRoutes } from "./routes/home-assistant.js";
import { registerMovementCoachSpeechRoutes } from "./routes/movement-coach-speech.js";
import { registerDesktopReleaseRoutes } from "./routes/desktop-releases.js";
import { HttpError } from "./http-utils.js";
import { registerAppVersionRoute } from "./routes/app-version.js";

function runtimeConfigScript(): string {
  return `window.__AVATARMEDIKI_CONFIG__ = Object.freeze(${JSON.stringify(
    config.runtimePublic
  )});\n`;
}

export async function createApplication(): Promise<{
  app: Application;
  close: () => Promise<void>;
}> {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  registerAppVersionRoute(app, config.clientDistDirectory);

  app.get("/healthz", (_request, response) => {
    response.setHeader("cache-control", "no-store");
    response.json({ ok: true });
  });
  app.get("/runtime-config.js", (_request, response) => {
    response
      .status(200)
      .set({
        "cache-control": "no-store",
        "content-type": "application/javascript; charset=utf-8",
      })
      .send(runtimeConfigScript());
  });

  installAuthentication(app);
  app.use(handleAuthenticationError);
  registerProfileRoute(app);
  registerDesktopReleaseRoutes(app);

  // Pairing must be reachable before the device has an application session.
  registerDevicePairingRoutes(app);
  registerMarketplaceRoutes(app);
  registerSpotifyRoutes(app);
  app.use("/api", requireAiApiAccess);
  registerMovementCoachSpeechRoutes(app);
  registerGuideSpeechRoutes(app);
  registerDocumentSpeechRoutes(app);
  registerHomeAssistantRoutes(app);
  registerMedicationStationRoutes(app);
  registerApiRoutes(app);
  app.all("/api", (_request, response) => {
    response.status(404).json({ error: "Not found" });
  });

  if (config.isProduction) {
    const staticFiles = express.static(config.clientDistDirectory, {
      fallthrough: true,
      index: false,
      maxAge: "1h",
      setHeaders(response, filePath) {
        if (filePath.includes(`${path.sep}downloads${path.sep}`)) {
          response.setHeader("cache-control", "no-store");
          return;
        }
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          response.setHeader(
            "cache-control",
            "public, max-age=31536000, immutable"
          );
        }
      },
    });
    app.use((request, response, next) => {
      if (request.path === "/index.html") {
        next();
        return;
      }
      staticFiles(request, response, next);
    });
  }

  const serveSpa = async (
    request: express.Request,
    response: express.Response
  ): Promise<void> => {
    if (
      config.isProduction &&
      /^\/settings\/video-recorder(?:\/|$)/.test(request.path)
    ) {
      response.status(404).end();
      return;
    }
    response.setHeader("cache-control", "no-store");
    try {
      response.sendFile("index.html", { root: config.clientDistDirectory });
    } catch (error) {
      throw error;
    }
  };

  if (config.isProduction) {
    app.get(
      [
        /^\/$/,
        /^\/settings(?:\/.*)?$/,
        /^\/menu(?:\/.*)?$/,
        "/test-data-recorder",
        "/download-tools",
        "/design-system",
      ],
      requireAiPageAccess,
      (request, response, next) => {
        void serveSpa(request, response).catch(next);
      }
    );
  }

  app.all(/^\/auth(?:\/.*)?$/, (request, response, next) => {
    if (isAuthProtocolPath(request.path) || request.path === "/auth/profile") {
      response.status(404).end();
      return;
    }
    next();
  });

  app.use((request, response) => {
    requireAiPageAccess(request, response, () => {
      response.status(404).end();
    });
  });

  const errorHandler: ErrorRequestHandler = (
    error,
    request,
    response,
    _next
  ) => {
    console.error("Express request failed", {
      method: request.method,
      status: error instanceof HttpError ? error.status : 500,
    });
    if (response.headersSent) {
      response.end();
      return;
    }
    if (request.path.startsWith("/api/")) {
      const status = error instanceof HttpError ? error.status : 500;
      response.status(status).json({
        error: status >= 500 ? "Server error" : error.message,
        ...(status < 500 ? { message: error.message } : {}),
      });
      return;
    }
    response.status(500).type("text").send("Internal Server Error");
  };
  app.use(errorHandler);

  return {
    app,
    close: async () => undefined,
  };
}
