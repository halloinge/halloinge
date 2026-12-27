import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Application } from "express";
import { config } from "../config.js";
import {
  createDesktopReleaseService,
  DesktopReleaseError,
} from "../services/desktop-releases.js";

const desktopReleases = createDesktopReleaseService({
  accessToken: config.desktopReleases.githubToken,
});

const forwardedHeaders = [
  "accept-ranges",
  "content-length",
  "content-range",
  "content-type",
  "etag",
  "last-modified",
] as const;

type DesktopDownload = ReturnType<typeof createDesktopReleaseService>["download"];

function registerDownloadRoute(
  app: Application,
  route: string,
  download: DesktopDownload,
): void {
  app.get(route, (request, response, next) => {
    const abortController = new AbortController();
    request.once("aborted", () => abortController.abort());
    const requestedAsset = request.params.asset || request.params.filename;

    void download(typeof requestedAsset === "string" ? requestedAsset : "", {
      range: request.header("range"),
      signal: abortController.signal,
    })
      .then(async ({ filename, response: upstream }) => {
        response.status(upstream.status);
        response.setHeader("cache-control", "private, no-store");
        response.setHeader(
          "content-disposition",
          `attachment; filename="${filename}"`,
        );
        for (const header of forwardedHeaders) {
          const value = upstream.headers.get(header);
          if (value) response.setHeader(header, value);
        }
        await pipeline(
          Readable.fromWeb(
            upstream.body as import("node:stream/web").ReadableStream<Uint8Array>,
          ),
          response,
        );
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted || response.headersSent) return;
        if (error instanceof DesktopReleaseError) {
          response
            .status(error.status)
            .setHeader("cache-control", "no-store")
            .json({ error: error.message });
          return;
        }
        next(error);
      });
  });
}

export function registerDesktopReleaseRoutes(app: Application): void {
  registerDownloadRoute(
    app,
    "/downloads/desktop/updates/:filename",
    desktopReleases.downloadUpdate,
  );
  registerDownloadRoute(
    app,
    "/downloads/desktop/:asset",
    desktopReleases.download,
  );
}
