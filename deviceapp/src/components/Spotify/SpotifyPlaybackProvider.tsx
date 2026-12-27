import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getDeviceCredential } from "@/lib/devicePairing";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { useDeviceControl } from "../DeviceControl";
import {
  SpotifyPlaybackContext,
  type SpotifyPlaylist,
  type SpotifyPlaybackSnapshot,
  type SpotifyActionResult,
  type SpotifyPlaybackContextValue,
} from "./context";

const SPOTIFY_SDK_URL = "https://sdk.scdn.co/spotify-player.js";
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

let spotifySdkPromise: Promise<typeof Spotify> | null = null;

const INITIAL_PLAYBACK: SpotifyPlaybackSnapshot = {
  playlistId: null,
  trackName: null,
  artistName: null,
  artworkUrl: null,
  durationMs: 0,
  positionMs: 0,
  paused: true,
};

function loadSpotifySdk(): Promise<typeof Spotify> {
  if (window.Spotify) return Promise.resolve(window.Spotify);
  if (spotifySdkPromise) return spotifySdkPromise;

  spotifySdkPromise = new Promise((resolve, reject) => {
    const previousReady = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => {
      previousReady?.();
      if (window.Spotify) resolve(window.Spotify);
      else reject(new Error("Spotify SDK ist nicht verfügbar."));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SPOTIFY_SDK_URL}"]`
    );
    if (existing) {
      existing.addEventListener(
        "error",
        () => {
          existing.remove();
          spotifySdkPromise = null;
          reject(new Error("Spotify SDK konnte nicht geladen werden."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = SPOTIFY_SDK_URL;
    script.async = true;
    script.addEventListener(
      "error",
      () => {
        script.remove();
        spotifySdkPromise = null;
        reject(new Error("Spotify SDK konnte nicht geladen werden."));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });

  return spotifySdkPromise;
}

function deviceHeaders(json = false): HeadersInit {
  const credential = getDeviceCredential();
  if (!credential) throw new Error("Das Gerät ist nicht gekoppelt.");
  return {
    "x-device-key": credential.deviceApiKey,
    ...(json ? { "content-type": "application/json" } : {}),
  };
}

async function responseMessage(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as {
      message?: unknown;
      error?: unknown;
    };
    if (typeof body.message === "string") return body.message;
    if (typeof body.error === "string" && body.error !== "Server error") {
      return body.error;
    }
  } catch {
    // Use the localized fallback below.
  }
  return fallback;
}

function normalizedPlaylists(value: unknown): SpotifyPlaylist[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const playlist = entry as Record<string, unknown>;
    const playlistId =
      typeof playlist.playlistId === "string" ? playlist.playlistId : "";
    const name = typeof playlist.name === "string" ? playlist.name.trim() : "";
    if (
      !PLAYLIST_ID_PATTERN.test(playlistId) ||
      !name ||
      seen.has(playlistId)
    ) {
      return [];
    }
    seen.add(playlistId);
    return [{ playlistId, name: name.slice(0, 160), artworkUrl: null }];
  });
}

function playlistIdFromContext(uri: string | null | undefined): string | null {
  const match = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(uri || "");
  return match?.[1] || null;
}

function publicError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function SpotifyPlaybackProvider({ children }: { children: ReactNode }) {
  const {
    data: deviceSettings,
    isLoading: settingsLoading,
    isError: settingsError,
    refetch: refetchSettings,
  } = useGetDeviceSettingsQuery();
  const {
    playbackVolumePercent: effectiveVolumePercent,
    radioState,
    registerBeforeRadioPlayback,
    stopRadio,
  } = useDeviceControl();
  const configuredPlaylists = useMemo(
    () => normalizedPlaylists(deviceSettings?.spotify?.playlists),
    [deviceSettings?.spotify?.playlists]
  );
  const [playlistArtwork, setPlaylistArtwork] = useState<
    Record<string, string | null>
  >({});
  const playlists = useMemo(
    () =>
      configuredPlaylists.map((playlist) => ({
        ...playlist,
        artworkUrl: playlistArtwork[playlist.playlistId] || null,
      })),
    [configuredPlaylists, playlistArtwork]
  );
  const [spotifyConfigured, setSpotifyConfigured] = useState<boolean | null>(
    null
  );
  const [accountConnected, setAccountConnected] = useState<boolean | null>(
    null
  );
  const [playerReady, setPlayerReady] = useState(false);
  const [playerLoading, setPlayerLoading] = useState(false);
  const [playback, setPlayback] =
    useState<SpotifyPlaybackSnapshot>(INITIAL_PLAYBACK);
  const playbackRef = useRef<SpotifyPlaybackSnapshot>(INITIAL_PLAYBACK);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const playlistsRef = useRef<SpotifyPlaylist[]>([]);
  const playerRef = useRef<Spotify.Player | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const playerPromiseRef = useRef<Promise<Spotify.Player> | null>(null);
  const accessTokenRef = useRef<{
    value: string;
    expiresAt: number;
  } | null>(null);
  const accessTokenPromiseRef = useRef<Promise<string> | null>(null);
  const connectionRevisionRef = useRef<string | null>(null);
  const [connectionRevision, setConnectionRevision] = useState<string | null>(
    null
  );
  const connectionGenerationRef = useRef(0);
  const resetConnection = useCallback(() => {
    connectionGenerationRef.current += 1;
    playerRef.current?.disconnect();
    playerRef.current = null;
    playerPromiseRef.current = null;
    deviceIdRef.current = null;
    accessTokenRef.current = null;
    accessTokenPromiseRef.current = null;
    setPlayerReady(false);
    setPlayerLoading(false);
    setPlayback(INITIAL_PLAYBACK);
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  useEffect(() => {
    playbackRef.current = playback;
  }, [playback]);

  const getAccessToken = useCallback(
    async (force = false) => {
      const cached = accessTokenRef.current;
      if (!force && cached && cached.expiresAt > Date.now() + 60_000) {
        return cached.value;
      }
      if (!force && accessTokenPromiseRef.current) {
        return accessTokenPromiseRef.current;
      }

      const generation = connectionGenerationRef.current;
      const request = (async () => {
        const response = await fetch("/api/spotify/token", {
          cache: "no-store",
          headers: deviceHeaders(),
        });
        if (!response.ok) {
          if (generation !== connectionGenerationRef.current)
            throw new Error("Die Spotify-Verbindung hat sich geändert.");
          if ([401, 403, 409].includes(response.status)) {
            resetConnection();
            setAccountConnected(false);
          }
          throw new Error(
            await responseMessage(
              response,
              "Das Spotify-Konto muss erneut verbunden werden."
            )
          );
        }
        const body = (await response.json()) as {
          accessToken?: unknown;
          expiresIn?: unknown;
        };
        if (typeof body.accessToken !== "string") {
          throw new Error("Spotify hat kein gültiges Zugriffstoken geliefert.");
        }
        const expiresIn =
          typeof body.expiresIn === "number" ? body.expiresIn : 3_600;
        if (generation !== connectionGenerationRef.current)
          throw new Error("Die Spotify-Verbindung hat sich geändert.");
        accessTokenRef.current = {
          value: body.accessToken,
          expiresAt: Date.now() + expiresIn * 1_000,
        };
        return body.accessToken;
      })();
      accessTokenPromiseRef.current = request;
      try {
        return await request;
      } finally {
        if (accessTokenPromiseRef.current === request) {
          accessTokenPromiseRef.current = null;
        }
      }
    },
    [resetConnection]
  );

  const refresh = useCallback(async () => {
    const status = await fetch("/api/spotify/status", {
      cache: "no-store",
      headers: deviceHeaders(),
    }).catch(() => null);

    if (!status?.ok) {
      if (status && [401, 403, 409].includes(status.status)) {
        resetConnection();
        setAccountConnected(false);
      }
      return;
    }
    const body = (await status.json()) as {
      configured?: unknown;
      connected?: unknown;
      revision?: unknown;
    };
    const revision = typeof body.revision === "string" ? body.revision : null;
    if (revision !== connectionRevisionRef.current || !body.connected) {
      resetConnection();
      connectionRevisionRef.current = revision;
      setConnectionRevision(revision);
    }
    setSpotifyConfigured(Boolean(body.configured));
    setAccountConnected(Boolean(body.connected));
  }, [resetConnection]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      if (!active) return;
      await refresh().catch(() => undefined);
    };
    void sync();
    const interval = window.setInterval(sync, 15_000);
    window.addEventListener("focus", sync);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
    };
  }, [refresh]);

  const playlistIdsKey = useMemo(
    () => playlists.map((playlist) => playlist.playlistId).join(","),
    [playlists]
  );

  useEffect(() => {
    if (!accountConnected || !spotifyConfigured || !playlistIdsKey) return;
    let active = true;

    const loadArtwork = async () => {
      const response = await fetch("/api/spotify/playlists", {
        cache: "no-store",
        headers: deviceHeaders(),
      });
      if (!response.ok) return;
      const body = (await response.json()) as {
        playlists?: Array<{ playlistId?: unknown; artworkUrl?: unknown }>;
      };
      const artworkById = new Map<string, string | null>();
      for (const playlist of body.playlists || []) {
        if (
          typeof playlist.playlistId === "string" &&
          (typeof playlist.artworkUrl === "string" ||
            playlist.artworkUrl === null)
        ) {
          artworkById.set(playlist.playlistId, playlist.artworkUrl);
        }
      }
      if (!active) return;
      setPlaylistArtwork((current) => {
        const next: Record<string, string | null> = {};
        for (const playlist of configuredPlaylists) {
          next[playlist.playlistId] = artworkById.has(playlist.playlistId)
            ? artworkById.get(playlist.playlistId) || null
            : current[playlist.playlistId] || null;
        }
        return next;
      });
    };

    void loadArtwork().catch(() => undefined);
    const interval = window.setInterval(loadArtwork, 6 * 60 * 60 * 1_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [
    accountConnected,
    configuredPlaylists,
    playlistIdsKey,
    spotifyConfigured,
  ]);

  const ensurePlayer = useCallback(async (): Promise<Spotify.Player> => {
    if (playerRef.current && deviceIdRef.current) return playerRef.current;
    if (playerPromiseRef.current) return playerPromiseRef.current;

    const generation = connectionGenerationRef.current;
    const request = (async () => {
      setPlayerLoading(true);
      setErrorMessage(null);
      try {
        const sdk = await loadSpotifySdk();
        await getAccessToken();
        if (generation !== connectionGenerationRef.current)
          throw new Error("Die Spotify-Verbindung hat sich geändert.");
        const player = new sdk.Player({
          name: "Hallo Inge",
          getOAuthToken: (callback) => {
            void getAccessToken()
              .then((token) => {
                if (generation === connectionGenerationRef.current)
                  callback(token);
              })
              .catch((error) =>
                setErrorMessage(
                  publicError(error, "Spotify konnte nicht autorisiert werden.")
                )
              );
          },
          volume: effectiveVolumePercent / 100,
        });
        playerRef.current = player;

        let readyTimeout: number | null = null;
        const ready = new Promise<Spotify.Player>((resolve, reject) => {
          readyTimeout = window.setTimeout(() => {
            reject(new Error("Spotify-Player antwortet nicht."));
          }, 15_000);
          player.addListener("ready", ({ device_id }) => {
            if (readyTimeout !== null) window.clearTimeout(readyTimeout);
            if (generation !== connectionGenerationRef.current) {
              player.disconnect();
              reject(new Error("Die Spotify-Verbindung hat sich geändert."));
              return;
            }
            deviceIdRef.current = device_id;
            setPlayerReady(true);
            resolve(player);
          });
          player.addListener("not_ready", () => {
            if (generation !== connectionGenerationRef.current) return;
            deviceIdRef.current = null;
            setPlayerReady(false);
          });
        });

        const reportPlayerError =
          (fallback: string) =>
          ({ message }: Spotify.PlayerError) => {
            if (generation !== connectionGenerationRef.current) return;
            setErrorMessage(message || fallback);
          };
        player.addListener(
          "initialization_error",
          reportPlayerError("Spotify konnte nicht gestartet werden.")
        );
        player.addListener("authentication_error", ({ message }) => {
          if (generation !== connectionGenerationRef.current) return;
          resetConnection();
          setAccountConnected(false);
          setErrorMessage(message || "Spotify muss erneut verbunden werden.");
        });
        player.addListener(
          "account_error",
          reportPlayerError("Für die Wiedergabe ist Spotify Premium nötig.")
        );
        player.addListener(
          "playback_error",
          reportPlayerError("Spotify konnte den Titel nicht wiedergeben.")
        );
        player.addListener("player_state_changed", (state) => {
          if (!state || generation !== connectionGenerationRef.current) return;
          const playlistId = playlistIdFromContext(state.context.uri);
          const allowed = playlistsRef.current.some(
            (playlist) => playlist.playlistId === playlistId
          );
          if (!state.paused && !allowed) {
            void player.pause();
            setErrorMessage(
              "Diese Wiedergabe wurde gestoppt, weil die Playlist nicht in der Begleit-App freigegeben ist."
            );
          }
          if (!allowed) {
            setPlayback(INITIAL_PLAYBACK);
            return;
          }
          const track = state.track_window.current_track;
          setPlayback({
            playlistId,
            trackName: track?.name || null,
            artistName:
              track?.artists.map((artist) => artist.name).join(", ") || null,
            artworkUrl: track?.album.images[0]?.url || null,
            durationMs: state.duration || track?.duration_ms || 0,
            positionMs: state.position || 0,
            paused: state.paused,
          });
          setErrorMessage(null);
        });

        if (!(await player.connect())) {
          if (readyTimeout !== null) window.clearTimeout(readyTimeout);
          throw new Error("Spotify-Player konnte nicht verbunden werden.");
        }
        const readyPlayer = await ready;
        if (generation !== connectionGenerationRef.current) {
          readyPlayer.disconnect();
          throw new Error("Die Spotify-Verbindung hat sich geändert.");
        }
        return readyPlayer;
      } catch (error) {
        if (generation !== connectionGenerationRef.current) throw error;
        playerRef.current?.disconnect();
        playerRef.current = null;
        deviceIdRef.current = null;
        setPlayerReady(false);
        const message = publicError(
          error,
          "Spotify ist gerade nicht verfügbar."
        );
        setErrorMessage(message);
        throw new Error(message);
      } finally {
        if (generation === connectionGenerationRef.current)
          setPlayerLoading(false);
      }
    })();
    playerPromiseRef.current = request;
    try {
      return await request;
    } finally {
      if (playerPromiseRef.current === request) playerPromiseRef.current = null;
    }
  }, [effectiveVolumePercent, getAccessToken, resetConnection]);

  useEffect(() => {
    if (accountConnected && spotifyConfigured && playlists.length > 0) {
      void ensurePlayer().catch(() => undefined);
    }
  }, [
    accountConnected,
    connectionRevision,
    ensurePlayer,
    playlists.length,
    spotifyConfigured,
  ]);

  useEffect(() => {
    if (playlists.length > 0 || !playerRef.current) return;
    void playerRef.current.pause();
    playerRef.current.disconnect();
    playerRef.current = null;
    deviceIdRef.current = null;
    setPlayerReady(false);
    setPlayback(INITIAL_PLAYBACK);
  }, [playlists.length]);

  useEffect(() => {
    const player = playerRef.current;
    if (player) void player.setVolume(effectiveVolumePercent / 100);
  }, [effectiveVolumePercent]);

  useEffect(
    () =>
      registerBeforeRadioPlayback(async () => {
        const player = playerRef.current;
        if (!player || playbackRef.current.paused) return;
        await player.pause();
        setPlayback((current) => ({ ...current, paused: true }));
      }),
    [registerBeforeRadioPlayback]
  );

  useEffect(() => {
    if (
      radioState.playbackState !== "playing" &&
      radioState.playbackState !== "loading"
    ) {
      return;
    }
    const player = playerRef.current;
    if (player && !playback.paused) void player.pause();
  }, [playback.paused, radioState.playbackState]);

  useEffect(() => {
    if (playback.paused || playback.durationMs <= 0) return;
    const interval = window.setInterval(() => {
      setPlayback((current) => ({
        ...current,
        positionMs: Math.min(current.durationMs, current.positionMs + 1_000),
      }));
    }, 1_000);
    return () => window.clearInterval(interval);
  }, [playback.durationMs, playback.paused]);

  useEffect(() => {
    const currentPlaylistId = playback.playlistId;
    if (
      !currentPlaylistId ||
      playlists.some((playlist) => playlist.playlistId === currentPlaylistId)
    ) {
      return;
    }
    void playerRef.current?.pause();
    setPlayback((current) => ({ ...current, playlistId: null, paused: true }));
    setErrorMessage(
      "Die laufende Playlist wurde in der Begleit-App entfernt und deshalb gestoppt."
    );
  }, [playback.playlistId, playlists]);

  useEffect(
    () => () => {
      playerRef.current?.disconnect();
      playerRef.current = null;
    },
    []
  );

  const playPlaylist = useCallback(
    async (playlistId: string): Promise<SpotifyActionResult> => {
      const playlist = playlistsRef.current.find(
        (candidate) => candidate.playlistId === playlistId
      );
      if (!playlist) {
        return {
          ok: false,
          error: {
            code: "not_allowed",
            message: "Diese Playlist ist nicht in der Begleit-App freigegeben.",
          },
        };
      }
      try {
        setErrorMessage(null);
        stopRadio();
        const player = await ensurePlayer();
        await player.activateElement();
        const spotifyDeviceId = deviceIdRef.current;
        if (!spotifyDeviceId)
          throw new Error("Spotify-Player ist nicht bereit.");
        const response = await fetch("/api/spotify/play", {
          method: "POST",
          headers: deviceHeaders(true),
          body: JSON.stringify({ playlistId, deviceId: spotifyDeviceId }),
        });
        if (!response.ok) {
          throw new Error(
            await responseMessage(
              response,
              "Die Spotify-Playlist konnte nicht gestartet werden."
            )
          );
        }
        return { ok: true, message: `„${playlist.name}“ wird abgespielt.` };
      } catch (error) {
        const message = publicError(
          error,
          "Die Spotify-Playlist konnte nicht gestartet werden."
        );
        setErrorMessage(message);
        return { ok: false, error: { code: "playback_failed", message } };
      }
    },
    [ensurePlayer, stopRadio]
  );

  const playerAction = useCallback(
    async (
      action: "toggle" | "next" | "previous" | "stop" | "resume" | "pause"
    ): Promise<SpotifyActionResult> => {
      try {
        const player = await ensurePlayer();
        if (action === "resume" || action === "pause") {
          const current = await player.getCurrentState();
          if (!current)
            throw new Error("Es ist noch kein Spotify-Titel ausgewählt.");
          if (action === "pause") await player.pause();
          else {
            stopRadio();
            await player.resume();
          }
          setPlayback((state) => ({ ...state, paused: action === "pause" }));
          return {
            ok: true,
            message:
              action === "pause"
                ? "Spotify wurde pausiert."
                : "Spotify wird fortgesetzt.",
          };
        }
        if (action === "stop") {
          if (playback.paused) {
            return { ok: true, message: "Spotify ist bereits gestoppt." };
          }
          await player.pause();
          setPlayback((current) => ({ ...current, paused: true }));
          return { ok: true, message: "Spotify wurde gestoppt." };
        }
        if (action === "toggle") {
          if (!playback.trackName) {
            const first = playlistsRef.current[0];
            if (!first) throw new Error("Es ist keine Playlist eingerichtet.");
            return await playPlaylist(first.playlistId);
          }
          if (playback.paused) {
            stopRadio();
            await player.resume();
          } else {
            await player.pause();
          }
          return {
            ok: true,
            message: playback.paused
              ? "Spotify wird fortgesetzt."
              : "Spotify wurde pausiert.",
          };
        }
        stopRadio();
        if (action === "next") await player.nextTrack();
        else await player.previousTrack();
        return {
          ok: true,
          message:
            action === "next"
              ? "Der nächste Titel wird abgespielt."
              : "Der vorherige Titel wird abgespielt.",
        };
      } catch (error) {
        const message = publicError(
          error,
          "Spotify konnte nicht bedient werden."
        );
        setErrorMessage(message);
        return { ok: false, error: { code: "playback_failed", message } };
      }
    },
    [ensurePlayer, playback.paused, playback.trackName, playPlaylist, stopRadio]
  );

  const value = useMemo<SpotifyPlaybackContextValue>(
    () => ({
      playlists,
      settingsLoading,
      settingsError: settingsError && !deviceSettings,
      spotifyConfigured,
      accountConnected,
      playerReady,
      playerLoading,
      playback,
      errorMessage,
      playPlaylist,
      togglePlayback: () => playerAction("toggle"),
      resumePlayback: () => playerAction("resume"),
      pausePlayback: () => playerAction("pause"),
      nextTrack: () => playerAction("next"),
      previousTrack: () => playerAction("previous"),
      stopPlayback: () => playerAction("stop"),
      refresh,
      retrySettings: () => void refetchSettings(),
    }),
    [
      accountConnected,
      deviceSettings,
      errorMessage,
      playback,
      playerAction,
      playerLoading,
      playerReady,
      playlists,
      playPlaylist,
      refresh,
      settingsLoading,
      settingsError,
      spotifyConfigured,
      refetchSettings,
    ]
  );

  return (
    <SpotifyPlaybackContext.Provider value={value}>
      {children}
    </SpotifyPlaybackContext.Provider>
  );
}
