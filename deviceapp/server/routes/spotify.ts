import type { Application, Request } from "express";
import { config } from "../config.js";
import { HttpError, asyncHandler, readRequestText } from "../http-utils.js";

const DEVICE_KEY_PATTERN = /^avmk_[a-f0-9]{64}$/;
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_DEVICE_ID_PATTERN = /^[A-Za-z0-9]{1,128}$/;
type PairedDeviceResponse = {
  settings?: {
    spotify?: {
      playlists?: Array<{ playlistId?: unknown }>;
    };
  };
};

type SpotifyImage = {
  url?: unknown;
};

function deviceKey(request: Request): string {
  const value = request.get("x-device-key") || "";
  if (!DEVICE_KEY_PATTERN.test(value)) {
    throw new HttpError("Invalid device key", 401);
  }
  return value;
}

function memoDeviceUrl(): string {
  const baseUrl = config.memo.apiUrl.replace(/\/+$/, "");
  if (!baseUrl) throw new HttpError("MEMO_API_URL is not configured", 503);
  return `${baseUrl}/devices/me`;
}

async function pairedDevice(request: Request): Promise<PairedDeviceResponse> {
  let upstream: globalThis.Response;
  const key = deviceKey(request);
  try {
    upstream = await fetch(memoDeviceUrl(), {
      headers: {
        accept: "application/json",
        "x-device-key": key,
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Spotify device validation failed", error);
    throw new HttpError("Pairing service is unavailable", 502);
  }

  if (!upstream.ok) {
    throw new HttpError(
      "Device credential was rejected",
      upstream.status === 401 || upstream.status === 403 ? upstream.status : 502
    );
  }

  return (await upstream.json()) as PairedDeviceResponse;
}

async function companionSpotify(
  request: Request,
  action: "status" | "token"
): Promise<Record<string, unknown>> {
  const baseUrl = config.memo.apiUrl.replace(/\/+$/, "");
  if (!baseUrl) throw new HttpError("MEMO_API_URL is not configured", 503);
  let upstream: globalThis.Response;
  const key = deviceKey(request);
  try {
    upstream = await fetch(`${baseUrl}/devices/spotify/${action}`, {
      headers: { accept: "application/json", "x-device-key": key },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new HttpError("Spotify ist gerade nicht erreichbar.", 502);
  }
  if (!upstream.ok) {
    throw new HttpError(
      upstream.status === 409
        ? "Bitte Spotify in der Companion App verbinden."
        : "Spotify ist gerade nicht erreichbar.",
      [401, 403, 409, 503].includes(upstream.status) ? upstream.status : 502
    );
  }
  return (await upstream.json()) as Record<string, unknown>;
}

async function refreshedAccessToken(
  request: Request
): Promise<{ accessToken: string; expiresIn: number }> {
  const token = await companionSpotify(request, "token");
  if (
    typeof token.accessToken !== "string" ||
    typeof token.expiresIn !== "number"
  ) {
    throw new HttpError(
      "Spotify hat kein gültiges Zugriffstoken geliefert.",
      502
    );
  }
  return { accessToken: token.accessToken, expiresIn: token.expiresIn };
}

async function jsonObject(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = JSON.parse(await readRequestText(request, 8_192)) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("not an object");
    }
    return value as Record<string, unknown>;
  } catch {
    throw new HttpError("Invalid JSON body", 400);
  }
}

function httpsImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function registerSpotifyRoutes(app: Application): void {
  app.get(
    "/api/spotify/status",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "no-store");
      response.json(await companionSpotify(request, "status"));
    })
  );

  app.get(
    "/api/spotify/token",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "no-store");
      response.json(await refreshedAccessToken(request));
    })
  );

  app.get(
    "/api/spotify/playlists",
    asyncHandler(async (request, response) => {
      const device = await pairedDevice(request);
      const token = await refreshedAccessToken(request);
      const configuredPlaylists = (
        device.settings?.spotify?.playlists || []
      ).flatMap((playlist) =>
        typeof playlist.playlistId === "string" &&
        PLAYLIST_ID_PATTERN.test(playlist.playlistId)
          ? [playlist.playlistId]
          : []
      );

      const playlists = await Promise.all(
        configuredPlaylists.map(async (playlistId) => {
          try {
            const upstream = await fetch(
              `https://api.spotify.com/v1/playlists/${playlistId}/images`,
              {
                headers: { authorization: `Bearer ${token.accessToken}` },
                signal: AbortSignal.timeout(10_000),
              }
            );
            if (!upstream.ok) return { playlistId, artworkUrl: null };
            const images = (await upstream.json()) as SpotifyImage[];
            return {
              playlistId,
              artworkUrl: httpsImageUrl(images[0]?.url),
            };
          } catch {
            return { playlistId, artworkUrl: null };
          }
        })
      );

      response.setHeader("cache-control", "no-store");
      response.json({ playlists });
    })
  );

  app.post(
    "/api/spotify/play",
    asyncHandler(async (request, response) => {
      const device = await pairedDevice(request);
      const body = await jsonObject(request);
      const playlistId =
        typeof body.playlistId === "string" ? body.playlistId : "";
      const spotifyDeviceId =
        typeof body.deviceId === "string" ? body.deviceId : "";
      if (
        !PLAYLIST_ID_PATTERN.test(playlistId) ||
        !SPOTIFY_DEVICE_ID_PATTERN.test(spotifyDeviceId)
      ) {
        throw new HttpError("Die Spotify-Wiedergabeanfrage ist ungültig.", 400);
      }

      const allowedPlaylistIds = new Set(
        (device.settings?.spotify?.playlists || []).flatMap((playlist) =>
          typeof playlist.playlistId === "string" &&
          PLAYLIST_ID_PATTERN.test(playlist.playlistId)
            ? [playlist.playlistId]
            : []
        )
      );
      if (!allowedPlaylistIds.has(playlistId)) {
        throw new HttpError(
          "Diese Spotify-Playlist ist nicht in der Begleit-App freigegeben.",
          403
        );
      }

      const token = await refreshedAccessToken(request);
      let upstream: globalThis.Response;
      try {
        const target = new URL("https://api.spotify.com/v1/me/player/play");
        target.searchParams.set("device_id", spotifyDeviceId);
        upstream = await fetch(target, {
          method: "PUT",
          headers: {
            authorization: `Bearer ${token.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            context_uri: `spotify:playlist:${playlistId}`,
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        console.error("Spotify playback request failed", error);
        throw new HttpError("Spotify ist gerade nicht erreichbar.", 502);
      }
      if (!upstream.ok) {
        throw new HttpError(
          upstream.status === 403
            ? "Für die Wiedergabe ist Spotify Premium erforderlich."
            : "Die Spotify-Wiedergabe konnte nicht gestartet werden.",
          upstream.status === 403 ? 403 : 502
        );
      }
      response.status(204).end();
    })
  );
}
