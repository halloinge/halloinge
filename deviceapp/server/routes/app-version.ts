import type { Application } from "express";

export function registerAppVersionRoute(app: Application, clientDistDirectory: string) {
  // Public build metadata only; register before auth, static files and SPA routes.
  app.get("/app-version.json", (_request, response) => {
    response.setHeader("cache-control", "no-store");
    response.sendFile("app-version.json", { root: clientDistDirectory }, (error) => {
      if (error && !response.headersSent) response.status(503).json({ error: "Build unavailable" });
    });
  });
}
