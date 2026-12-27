import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { config } from "../config";
import { registerSpotifyRoutes } from "./spotify";

test("Spotify uses the paired patient backend, ignores legacy browser credentials and enforces playlist allowlists", async (t) => {
  const originalUrl = config.memo.apiUrl;
  Object.defineProperty(config.memo, "apiUrl", {
    value: "https://companion.invalid/v1",
    configurable: true,
  });
  t.after(() =>
    Object.defineProperty(config.memo, "apiUrl", { value: originalUrl })
  );
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  let tokenStatus = 200;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.startsWith("http://127.0.0.1:"))
        return originalFetch(url, init);
      calls.push(target);
      assert.equal(
        new Headers(init?.headers).get("x-device-key"),
        `avmk_${"a".repeat(64)}`
      );
      assert.equal(new Headers(init?.headers).get("cookie"), null);
      if (target.endsWith("/devices/spotify/status"))
        return Response.json({
          configured: true,
          connected: true,
          revision: "patient-connection",
        });
      if (target.endsWith("/devices/spotify/token"))
        return Response.json(
          { accessToken: "short-lived", expiresIn: 3600 },
          { status: tokenStatus }
        );
      if (target.endsWith("/devices/me"))
        return Response.json({ settings: { spotify: { playlists: [] } } });
      throw new Error(`Unexpected request: ${target}`);
    }
  );
  const app = express();
  registerSpotifyRoutes(app);
  app.use(
    (
      error: { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => res.status(error.status || 500).end()
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  );
  const base = `http://127.0.0.1:${
    (server.address() as import("node:net").AddressInfo).port
  }/api/spotify`;
  assert.equal((await fetch(`${base}/token`)).status, 401);
  assert.deepEqual(calls, []);
  const headers = {
    "x-device-key": `avmk_${"a".repeat(64)}`,
    cookie: "avatarmediki_spotify_refresh=old-other-patient-token",
  };
  const status = await fetch(`${base}/status`, { headers });
  assert.equal(status.headers.get("cache-control"), "no-store");
  assert.equal((await status.json()).revision, "patient-connection");
  const token = await fetch(`${base}/token`, { headers });
  assert.deepEqual(await token.json(), {
    accessToken: "short-lived",
    expiresIn: 3600,
  });
  tokenStatus = 409;
  assert.equal((await fetch(`${base}/token`, { headers })).status, 409);
  const play = await fetch(`${base}/play`, {
    method: "POST",
    headers,
    body: JSON.stringify({ playlistId: "a".repeat(22), deviceId: "player" }),
  });
  assert.equal(play.status, 403);
  assert.equal(
    (await fetch(`${base}/login`, { method: "POST", headers })).status,
    404
  );
});
