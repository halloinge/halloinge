import { readBookmark, rememberEpisode } from "./episodeBookmark";
import { useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import { focusDeviceControl, useKeyboardNavigation } from "@/lib/deviceKeyboard";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconRotateClockwise, IconSearch } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  AccessibleButton,
  VideoPlayerControls,
  ReturnButton,
  ChoiceNavigation,
  ContentNavigation,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  StatusIndicator,
  Form,
  NativeInput,
} from "@/components/DeviceUI";
import OnScreenKeyboard from "@/components/Settings/OnScreenKeyboard";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { getDeviceCredential } from "@/lib/devicePairing";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { resolveCompanionApiUrl } from "@/components/MainMenu/companionPhotos";
import {
  playlistFromRouteSegment,
  youtubeParentPath,
  youtubePlaylistPath,
  youtubeRouteFromPathname,
  youtubeSearchPath,
  youtubeSearchVideoPath,
  youtubeVideoPath,
} from "./youtubeRoutes";
import styles from "./youtubeApp.module.scss";
import { loadYouTubePlayerApi, type YouTubePlayer } from "./youtubePlayerApi";

type YouTubePlaylist = {
  latestFirst?: boolean;
  playlistId: string;
  name: string;
};

type YouTubeVideo = {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string | null;
};

type VideoPage = {
  videos: YouTubeVideo[];
  nextPageToken: string | null;
};

type YouTubeAppProps = {
  view: "selection" | "player";
  pathname: string;
  onReturn: () => void;
  onNavigatePath: (path: string) => void;
};

type SelectionSection = "home" | "playlist" | "search";

const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const MAX_ROUTE_LOOKUP_PAGES = 10;

function normalizedPlaylists(value: unknown): YouTubePlaylist[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const playlist = entry as Record<string, unknown>;
    const playlistId = typeof playlist.playlistId === "string" ? playlist.playlistId : "";
    const name = typeof playlist.name === "string" ? playlist.name.trim() : "";
    if (!PLAYLIST_ID_PATTERN.test(playlistId) || !name || seen.has(playlistId)) {
      return [];
    }
    seen.add(playlistId);
    return [{ playlistId, name: name.slice(0, 160), latestFirst: playlist.latestFirst === true }];
  });
}

function normalizedVideoPage(value: unknown): VideoPage {
  if (!value || typeof value !== "object") {
    return { videos: [], nextPageToken: null };
  }
  const page = value as Record<string, unknown>;
  const seen = new Set<string>();
  const videos = Array.isArray(page.videos)
    ? page.videos.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const video = entry as Record<string, unknown>;
        const videoId = typeof video.videoId === "string" ? video.videoId : "";
        const title = typeof video.title === "string" ? video.title.trim() : "";
        if (!VIDEO_ID_PATTERN.test(videoId) || !title || seen.has(videoId)) {
          return [];
        }
        seen.add(videoId);
        return [
          {
            videoId,
            title: title.slice(0, 180),
            channelName:
              typeof video.channelName === "string" && video.channelName.trim()
                ? video.channelName.trim().slice(0, 120)
                : "YouTube",
            thumbnailUrl: typeof video.thumbnailUrl === "string" ? video.thumbnailUrl : null,
          },
        ];
      })
    : [];
  return {
    videos,
    nextPageToken: typeof page.nextPageToken === "string" ? page.nextPageToken : null,
  };
}

async function responseMessage(response: Response): Promise<string> {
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
    // Fall through to the stable patient-facing message.
  }
  return "YouTube ist gerade nicht erreichbar. Versuche es bitte später erneut.";
}

const FALLBACK_THUMBNAIL = "/menu-icons/familiar-v1/youtube.png";

function YouTubeThumbnail({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  const fallback = !src || failed;
  return (
    <img
      src={fallback ? FALLBACK_THUMBNAIL : src}
      alt=""
      className={fallback ? styles.fallbackThumbnail : undefined}
      onError={fallback ? undefined : () => setFailed(true)}
    />
  );
}

export default function YouTubeApp({ view, pathname, onReturn, onNavigatePath }: YouTubeAppProps) {
  const t = useDeviceText();
  const {
    data: deviceSettings,
    isLoading: settingsLoading,
    isError: settingsError,
    refetch: refetchSettings,
  } = useGetDeviceSettingsQuery();
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const playlistLoadIdRef = useRef(0);
  const loadedPlaylistIdRef = useRef<string | null>(null);
  const lastPlaylistLookupRef = useRef<{
    playlistId: string;
    videoId?: string;
  } | null>(null);
  const [youtubeConfigured, setYoutubeConfigured] = useState<boolean | null>(null);
  const [defaultPlaylists, setDefaultPlaylists] = useState<YouTubePlaylist[]>([]);
  const playlists = useMemo(
    () =>
      deviceSettings?.youtube?.playlists?.length
        ? normalizedPlaylists(deviceSettings.youtube.playlists)
        : defaultPlaylists,
    [deviceSettings?.youtube?.playlists, defaultPlaylists],
  );
  const patient = useGetPairedDeviceIdentityQuery().currentData?.patientId;
  const [latest, setLatest] = useState<Record<string, YouTubeVideo>>({});
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!playlists.some(playlist => playlist.latestFirst)) return;
    const interval = window.setInterval(() => setRefresh(previous => previous + 1), 600000);
    return () => clearInterval(interval);
  }, [playlists]);
  const [playlistThumbnails, setPlaylistThumbnails] = useState<Record<string, string | null>>({});
  const [section, setSection] = useState<SelectionSection>("home");
  const [selectedPlaylist, setSelectedPlaylist] = useState<YouTubePlaylist | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideo | null>(null);
  const [playlistVideos, setPlaylistVideos] = useState<YouTubeVideo[]>([]);
  const [playlistNextPageToken, setPlaylistNextPageToken] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [videoChoice, setVideoChoice] = useState(0);
  const searchResults = useRef<Array<HTMLButtonElement | null>>([]);
  const [searchVideos, setSearchVideos] = useState<YouTubeVideo[]>([]);
  const [searchNextPageToken, setSearchNextPageToken] = useState<string | null>(null);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const { webKeyboard, inputMode } = useKeyboardMode();
  const [keyboardRequested, setKeyboardVisible] = useState(false);
  const keyboardVisible = !useKeyboardNavigation() && webKeyboard && keyboardRequested;

  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const playerVisible =
    view === "player" &&
    Boolean(selectedVideo) &&
    !settingsLoading &&
    !(settingsError && !deviceSettings) &&
    youtubeConfigured === true;
  const videoId = selectedVideo?.videoId;
  const videoTitle = selectedVideo?.title;
  const bookmarkKey = patient && selectedPlaylist?.latestFirst && section === "playlist"
    ? "inge.episode." + patient + "." + selectedPlaylist.playlistId : "";
  const unfinished = readBookmark(bookmarkKey);
  const latestEpisode = selectedPlaylist?.latestFirst ? latest[selectedPlaylist.playlistId] : undefined;

  useEffect(() => {
    if (!playerVisible || !videoId || !playerHostRef.current) return;
    const host = playerHostRef.current;
    let cancelled = false;
    let player: YouTubePlayer | undefined;
    let playing = false;
    const save = () => {
      if (!player || !playing || !bookmarkKey) return;
      rememberEpisode(bookmarkKey, videoId, player.getCurrentTime(), player.getDuration());
    };
    const autosave = window.setInterval(save, 10000);
    window.addEventListener("pagehide", save);
    setPlayerReady(false);
    setIsPlaying(false);
    const fail = () => {
      if (cancelled) return;
      setIsPlaying(false);
      setErrorMessage(
        "Der Film kann gerade nicht abgespielt werden. Gehe zurück und öffne ihn erneut.",
      );
    };
    const timeout = window.setTimeout(fail, 20000);
    void loadYouTubePlayerApi()
      .then((api) => {
        if (cancelled) return;
        // The API owns this element so React and player.destroy never remove the same node.
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&controls=0&disablekb=1&enablejsapi=1&fs=0&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`;
        iframe.title = videoTitle || "Film";
        iframe.tabIndex = -1;
        iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
        host.append(iframe);
        player = new api.Player(iframe, {
          events: {
            onReady: () => {
              if (cancelled) return;
              clearTimeout(timeout);
              setErrorMessage("");
              const bookmark = readBookmark(bookmarkKey, videoId);
              if (bookmark?.videoId === videoId) player?.seekTo(bookmark.seconds, true);
              setPlayerReady(true);
            },
            onStateChange: ({ data }) => {
              if (cancelled) return;
              if (data === 1) playing = true;
              if (data === 2 || data === 0) {
                save();
                playing = false;
              }
              setIsPlaying(data === 1);
            },
            onError: () => {
              clearTimeout(timeout);
              fail();
            },
            onAutoplayBlocked: () => {
              if (!cancelled) setIsPlaying(false);
            },
          },
        });
        playerRef.current = player;
      })
      .catch(fail);
    return () => {
      cancelled = true;
      save();
      clearInterval(autosave);
      window.removeEventListener("pagehide", save);
      clearTimeout(timeout);
      playerRef.current = null;
      player?.destroy();
      host.replaceChildren();
    };
  }, [playerVisible, videoId, videoTitle, bookmarkKey]);

  const companionApiUrl = useMemo(
    () =>
      resolveCompanionApiUrl({
        configuredApiUrl: runtimeConfig.companionApiUrl,
        companionDeviceSocketUrl:
          runtimeConfig.companionDeviceSocketUrl || runtimeConfig.memoWssUrl,
        browserLocation: window.location.href,
      }),
    [],
  );

  const youtubeEndpoint = useCallback(
    (path: string): URL => {
      if (!companionApiUrl) {
        throw new Error("Die Begleit-App ist für YouTube nicht eingerichtet.");
      }
      return new URL(`/v1/devices/youtube${path}`, companionApiUrl);
    },
    [companionApiUrl],
  );

  const deviceHeaders = useCallback((): HeadersInit => {
    const credential = getDeviceCredential();
    return credential ? { "x-device-key": credential.deviceApiKey } : {};
  }, []);

  const refreshYouTubeSettings = useCallback(async () => {
    try {
      const statusResponse = await fetch(youtubeEndpoint("/status"), {
        cache: "no-store",
        headers: deviceHeaders(),
      });
      if (!statusResponse.ok) throw new Error("YouTube status unavailable");
      const status = (await statusResponse.json()) as {
        configured?: unknown;
        defaultPlaylists?: unknown;
      };
      setDefaultPlaylists(normalizedPlaylists(status.defaultPlaylists));
      setYoutubeConfigured(status.configured === true);
    } catch {
      setYoutubeConfigured(null);
    }
  }, [deviceHeaders, youtubeEndpoint]);

  useEffect(() => {
    void refreshYouTubeSettings();
    const refreshOnFocus = () => void refreshYouTubeSettings();
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [refreshYouTubeSettings]);

  const requestVideoPage = useCallback(
    async (path: string, pageToken?: string | null): Promise<VideoPage> => {
      const target = youtubeEndpoint(path);
      if (pageToken) target.searchParams.set("pageToken", pageToken);
      const response = await fetch(target, {
        cache: "no-store",
        headers: deviceHeaders(),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      return normalizedVideoPage(await response.json());
    },
    [deviceHeaders, youtubeEndpoint],
  );

  useEffect(() => {
    if (settingsLoading || youtubeConfigured !== true) return;
    let cancelled = false;
    void Promise.all(
      playlists.map(async (playlist) => {
        try {
          const page = await requestVideoPage(
            `/playlists/${encodeURIComponent(playlist.playlistId)}/videos`,
          );
          if (!cancelled) {
            if (playlist.latestFirst) setLatest(previous => ({ ...previous, [playlist.playlistId]: page.videos[0] }));
            setPlaylistThumbnails((current) => ({
              ...current,
              [playlist.playlistId]:
                page.videos.find((video) => video.thumbnailUrl)?.thumbnailUrl ?? null,
            }));
          }
        } catch {
          // Keep the local cover when a playlist is empty or unavailable.
        }
      }),
    );
    return () => {
      cancelled = true;
    };
  }, [playlists, requestVideoPage, settingsLoading, youtubeConfigured, refresh]);

  const loadPlaylist = useCallback(
    async (playlist: YouTubePlaylist, requestedVideoId?: string) => {
      const loadId = ++playlistLoadIdRef.current;
      loadedPlaylistIdRef.current = null;
      lastPlaylistLookupRef.current = {
        playlistId: playlist.playlistId,
        videoId: requestedVideoId,
      };
      setSection("playlist");
      setSelectedPlaylist(playlist);
      setSelectedVideo(null);
      setPlaylistVideos([]);
      setPlaylistNextPageToken(null);
      setErrorMessage("");
      setKeyboardVisible(false);
      setLoadingVideos(true);
      try {
        let page = await requestVideoPage(
          `/playlists/${encodeURIComponent(playlist.playlistId)}/videos`,
        );
        const videos = [...page.videos];
        let pageCount = 1;
        while (
          requestedVideoId &&
          !videos.some((video) => video.videoId === requestedVideoId) &&
          page.nextPageToken &&
          pageCount < MAX_ROUTE_LOOKUP_PAGES
        ) {
          page = await requestVideoPage(
            `/playlists/${encodeURIComponent(playlist.playlistId)}/videos`,
            page.nextPageToken,
          );
          videos.push(...page.videos);
          pageCount += 1;
        }

        if (loadId !== playlistLoadIdRef.current) return;
        loadedPlaylistIdRef.current = playlist.playlistId;
        setPlaylistVideos(videos);
        if (playlist.latestFirst) setLatest(previous => ({ ...previous, [playlist.playlistId]: videos[0] }));
        setPlaylistNextPageToken(page.nextPageToken);
        if (requestedVideoId) {
          const requestedVideo = videos.find((video) => video.videoId === requestedVideoId) ?? null;
          setSelectedVideo(requestedVideo);
          if (!requestedVideo) {
            setErrorMessage("Dieses Video wurde in der ausgewählten Playlist nicht gefunden.");
          }
        }
      } catch (error) {
        if (loadId !== playlistLoadIdRef.current) return;
        loadedPlaylistIdRef.current = playlist.playlistId;
        setErrorMessage(
          error instanceof Error ? error.message : "Playlist konnte nicht geladen werden.",
        );
      } finally {
        if (loadId === playlistLoadIdRef.current) {
          setLoadingVideos(false);
        }
      }
    },
    [requestVideoPage],
  );

  useEffect(() => {
    const route = youtubeRouteFromPathname(pathname);
    if (!route) return;

    if (route.kind === "overview") {
      playlistLoadIdRef.current += 1;
      setSection("home");
      setSelectedPlaylist(null);
      setSelectedVideo(null);
      setErrorMessage("");
      setKeyboardVisible(false);
      setLoadingVideos(false);
      return;
    }

    if (route.kind === "search" || route.kind === "search-video") {
      playlistLoadIdRef.current += 1;
      setSection("search");
      setSelectedPlaylist(null);
      setLoadingVideos(false);
      if (route.kind === "search") {
        setSelectedVideo(null);
        setErrorMessage("");
        return;
      }

      const video = searchVideos.find((candidate) => candidate.videoId === route.videoId) ?? null;
      setSelectedVideo(video);
      if (!video) {
        setErrorMessage("Öffne dieses Video erneut über die YouTube-Suche.");
      }
      return;
    }

    if (settingsLoading || youtubeConfigured !== true) return;
    const playlist = playlistFromRouteSegment(playlists, route.playlistSegment);
    if (!playlist) {
      playlistLoadIdRef.current += 1;
      setSection("home");
      setSelectedPlaylist(null);
      setSelectedVideo(null);
      setLoadingVideos(false);
      setErrorMessage("Diese YouTube-Playlist wurde nicht gefunden.");
      return;
    }

    if (selectedPlaylist?.playlistId === playlist.playlistId && loadingVideos) {
      return;
    }

    if (
      selectedPlaylist?.playlistId === playlist.playlistId &&
      loadedPlaylistIdRef.current === playlist.playlistId
    ) {
      setSection("playlist");
      setSelectedPlaylist(playlist);
      if (route.kind === "playlist") {
        setSelectedVideo(null);
        setErrorMessage("");
        return;
      }

      const requestedVideo =
        playlistVideos.find((video) => video.videoId === route.videoId) ?? null;
      if (requestedVideo) {
        setSelectedVideo(requestedVideo);
        setErrorMessage("");
        return;
      }
      if (
        lastPlaylistLookupRef.current?.playlistId === playlist.playlistId &&
        lastPlaylistLookupRef.current.videoId === route.videoId
      ) {
        return;
      }
    }

    void loadPlaylist(playlist, route.kind === "playlist-video" ? route.videoId : undefined);
  }, [
    loadPlaylist,
    loadingVideos,
    pathname,
    playlistVideos,
    playlists,
    searchVideos,
    selectedPlaylist?.playlistId,
    settingsLoading,
    youtubeConfigured,
  ]);

  const loadMorePlaylistVideos = async () => {
    if (!selectedPlaylist || !playlistNextPageToken || loadingVideos) return;
    setLoadingVideos(true);
    setErrorMessage("");
    try {
      const page = await requestVideoPage(
        `/playlists/${encodeURIComponent(selectedPlaylist.playlistId)}/videos`,
        playlistNextPageToken,
      );
      setPlaylistVideos((current) => [...current, ...page.videos]);
      setPlaylistNextPageToken(page.nextPageToken);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Weitere Videos konnten nicht geladen werden.",
      );
    } finally {
      setLoadingVideos(false);
    }
  };

  const runSearch = useCallback(
    async (pageToken?: string | null, requestedQuery?: string) => {
      const query = (requestedQuery ?? searchQuery).replace(/\s+/g, " ").trim();
      setSection("search");
      setSearchQuery(query);
      setKeyboardVisible(false);
      if (query.length < 2) {
        setErrorMessage("Gib bitte mindestens zwei Zeichen ein.");
        return;
      }
      setLoadingVideos(true);
      setErrorMessage("");
      try {
        const page = await requestVideoPage(
          `/search?${new URLSearchParams({ q: query }).toString()}`,
          pageToken,
        );
        if (!pageToken) setVideoChoice(0);
        setSubmittedQuery(query);
        setSearchVideos((current) => (pageToken ? [...current, ...page.videos] : page.videos));
        setSearchNextPageToken(page.nextPageToken);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "Die Suche konnte nicht geladen werden.",
        );
      } finally {
        setLoadingVideos(false);
      }
    },
    [requestVideoPage, searchQuery],
  );

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runSearch();
  };

  const playVideo = useCallback(
    (video: YouTubeVideo) => {
      setSelectedVideo(video);
      setKeyboardVisible(false);
      setErrorMessage("");
      if (section === "playlist" && selectedPlaylist) {
        onNavigatePath(youtubeVideoPath(selectedPlaylist, playlists, video.videoId));
      } else {
        onNavigatePath(youtubeSearchVideoPath(video.videoId));
      }
    },
    [onNavigatePath, playlists, section, selectedPlaylist],
  );

  const visibleVideos = section === "playlist" ? playlistVideos : searchVideos;
  const selectedVideoIndex = selectedVideo
    ? visibleVideos.findIndex(({ videoId }) => videoId === selectedVideo.videoId)
    : -1;

  const selectRelativeVideo = useCallback(
    (offset: -1 | 1) => {
      if (visibleVideos.length === 0) {
        return {
          ok: false as const,
          error: {
            code: "not_available",
            message: "Es ist kein Video ausgewählt.",
          },
        };
      }
      const currentIndex = Math.max(0, selectedVideoIndex);
      const nextIndex = Math.max(0, Math.min(visibleVideos.length - 1, currentIndex + offset));
      const video = visibleVideos[nextIndex];
      playVideo(video);
      return { message: `„${video.title}“ wird abgespielt.` };
    },
    [playVideo, selectedVideoIndex, visibleVideos],
  );

  useRegisterActiveAppControls({
    id: "youtube",
    label: "YouTube",
    back:
      view === "player" || section !== "home"
        ? () => {
            handleReturn();
            return { message: "Die vorherige YouTube-Ansicht wird geöffnet." };
          }
        : undefined,
    ...(visibleVideos.length > 0
      ? {
          next: () => selectRelativeVideo(1),
          previous: () => selectRelativeVideo(-1),
        }
      : {}),
    actions: [
      {
        id: "search",
        description: "Sucht YouTube nach einem eindeutig genannten Suchbegriff.",
        parameters: {
          type: "object",
          properties: {
            query: {
              type: "string",
              minLength: 2,
              maxLength: 100,
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (typeof args.query !== "string") {
            throw new Error("Der YouTube-Suchbegriff muss Text sein.");
          }
          const query = args.query.replace(/\s+/g, " ").trim().slice(0, 100);
          if (query.length < 2) {
            throw new Error("Der YouTube-Suchbegriff ist zu kurz.");
          }
          return { query };
        },
        execute: async ({ query }) => {
          const requestedQuery = String(query);
          onNavigatePath(youtubeSearchPath());
          await runSearch(null, requestedQuery);
          return {
            message: `YouTube wurde nach „${requestedQuery}“ durchsucht.`,
            state: { view: "search", searchQuery: requestedQuery },
          };
        },
      },
      ...(section === "home" && playlists.length > 0
        ? [
            {
              id: "open_playlist",
              description:
                "Öffnet eine freigegebene YouTube-Playlist anhand ihrer sichtbaren Nummer.",
              parameters: {
                type: "object" as const,
                properties: {
                  number: {
                    type: "integer",
                    minimum: 1,
                    maximum: playlists.length,
                  },
                },
                required: ["number"],
                additionalProperties: false as const,
              },
              parseArguments: (args: Record<string, unknown>) => {
                if (typeof args.number !== "number" || !Number.isInteger(args.number)) {
                  throw new Error("Die Playlist-Nummer muss eine ganze Zahl sein.");
                }
                return { number: args.number };
              },
              execute: ({ number }: Record<string, unknown>) => {
                const playlist = playlists[Number(number) - 1];
                if (!playlist) {
                  return {
                    ok: false as const,
                    error: {
                      code: "not_found",
                      message: `Nenne bitte eine Playlist-Nummer zwischen 1 und ${playlists.length}.`,
                    },
                  };
                }
                onNavigatePath(youtubePlaylistPath(playlist, playlists));
                return { message: `Die Playlist „${playlist.name}“ wird geöffnet.` };
              },
            },
          ]
        : []),
      ...(visibleVideos.length > 0
        ? [
            {
              id: "play_video",
              description: "Spielt ein sichtbares YouTube-Video anhand seiner Nummer ab.",
              endAssistantSession: true,
              parameters: {
                type: "object" as const,
                properties: {
                  number: {
                    type: "integer",
                    minimum: 1,
                    maximum: visibleVideos.length,
                  },
                },
                required: ["number"],
                additionalProperties: false as const,
              },
              parseArguments: (args: Record<string, unknown>) => {
                if (typeof args.number !== "number" || !Number.isInteger(args.number)) {
                  throw new Error("Die Video-Nummer muss eine ganze Zahl sein.");
                }
                return { number: args.number };
              },
              execute: ({ number }: Record<string, unknown>) => {
                const video = visibleVideos[Number(number) - 1];
                if (!video) {
                  return {
                    ok: false as const,
                    error: {
                      code: "not_found",
                      message: `Nenne bitte eine Video-Nummer zwischen 1 und ${visibleVideos.length}.`,
                    },
                  };
                }
                playVideo(video);
                return { message: `„${video.title}“ wird abgespielt.` };
              },
            },
          ]
        : []),
      ...(view === "player" && selectedVideo
        ? [
            {
              id: "play",
              description: "Setzt das aktuelle YouTube-Video fort.",
              endAssistantSession: true,
              execute: () => {
                sendPlayerCommand("playVideo");
                return { message: "Das Video wird fortgesetzt." };
              },
            },
            {
              id: "pause",
              description: "Pausiert das aktuelle YouTube-Video.",
              execute: () => {
                sendPlayerCommand("pauseVideo");
                return { message: "Das Video wurde pausiert." };
              },
            },
            {
              id: "restart",
              description: "Startet das aktuelle YouTube-Video von vorn.",
              endAssistantSession: true,
              execute: () => {
                sendPlayerCommand("seekTo");
                return { message: "Das Video startet von vorn." };
              },
            },
            {
              id: "seek_backward",
              description: "Spult den Film zehn Sekunden zurück.",
              execute: () => {
                seekVideo(-10);
                return { message: "Zehn Sekunden zurückgespult." };
              },
            },
            {
              id: "seek_forward",
              description: "Spult den Film zehn Sekunden vor.",
              execute: () => {
                seekVideo(10);
                return { message: "Zehn Sekunden vorgespult." };
              },
            },
          ]
        : []),
      ...((section === "playlist" && playlistNextPageToken) ||
      (section === "search" && searchNextPageToken)
        ? [
            {
              id: "load_more",
              description: "Lädt weitere Videos in der aktuellen Liste.",
              execute: async () => {
                if (section === "playlist") {
                  await loadMorePlaylistVideos();
                } else {
                  await runSearch(searchNextPageToken);
                }
                return { message: "Weitere Videos wurden geladen." };
              },
            },
          ]
        : []),
    ],
    getState: () => ({
      view: view === "player" ? "player" : section,
      selectedPlaylist: selectedPlaylist?.name || null,
      currentVideo: selectedVideo?.title || null,
      searchQuery: submittedQuery || null,
      availablePlaylists: playlists.map(({ name }, index) => ({
        number: index + 1,
        name,
      })),
      visibleVideos: visibleVideos.map(({ title, channelName }, index) => ({
        number: index + 1,
        title,
        channelName,
      })),
      moreVideosAvailable: Boolean(
        section === "playlist" ? playlistNextPageToken : searchNextPageToken,
      ),
    }),
    getNavigation: () => ({
      kind: "item",
      current: selectedVideoIndex >= 0 ? selectedVideoIndex + 1 : null,
      total: visibleVideos.length || null,
      currentLabel: selectedVideo?.title || null,
      previousLabel:
        selectedVideoIndex > 0 ? visibleVideos[selectedVideoIndex - 1]?.title || null : null,
      nextLabel:
        selectedVideoIndex >= 0
          ? visibleVideos[selectedVideoIndex + 1]?.title || null
          : visibleVideos[0]?.title || null,
      hasPrevious: selectedVideoIndex > 0,
      hasNext: visibleVideos.length > 0 && selectedVideoIndex < visibleVideos.length - 1,
    }),
  });

  const sendPlayerCommand = (command: "playVideo" | "pauseVideo" | "seekTo") => {
    const player = playerRef.current;
    if (!playerReady || !player) return;
    if (command === "seekTo") {
      player.seekTo(0, true);
      player.playVideo();
    } else {
      player[command]();
    }
  };

  const seekVideo = (offset: number) => {
    const player = playerRef.current;
    if (!playerReady || !player) return;
    const duration = player.getDuration();
    const target = Math.max(0, player.getCurrentTime() + offset);
    player.seekTo(duration > 0 ? Math.min(duration, target) : target, true);
  };

  const handleReturn = () => {
    setKeyboardVisible(false);
    const route = youtubeRouteFromPathname(pathname);
    if (!route || route.kind === "overview") {
      onReturn();
      return;
    }
    onNavigatePath(youtubeParentPath(route));
  };

  const [homeChoice, setHomeChoice] = useState(0);
  const searchIndex = Math.max(0, Math.min(videoChoice, searchVideos.length - 1));
  const moveToResult = (index: number) => {
    const target = searchResults.current[index];
    if (target) focusDeviceControl(target);
  };
  const homeIndex = Math.min(homeChoice, playlists.length);
  const videoCount = playlistVideos.length + (playlistNextPageToken ? 1 : 0);
  const videoIndex = Math.max(0, Math.min(videoChoice, videoCount - 1));
  const openPlaylist = (index: number) => {
    setVideoChoice(0);
    setHomeChoice(index);
    onNavigatePath(youtubePlaylistPath(playlists[index], playlists));
  };
  const openSearch = () => {
    setSearchQuery("");
    setSubmittedQuery("");
    setSearchVideos([]);
    setSearchNextPageToken(null);
    setSection("search");
    setKeyboardVisible(true);
    setErrorMessage("");
    onNavigatePath(youtubeSearchPath());
  };
  const choosing =
    !playerVisible && youtubeConfigured && !settingsLoading && !(settingsError && !deviceSettings);

  const renderVideoGrid = (
    videos: YouTubeVideo[],
    emptyMessage: string,
    nextPageToken: string | null,
    loadMore: () => void,
  ) => (
    <>
      {videos.length > 0 ? (
        <SelectableGrid ariaLabel="Videos" className={styles.videoGrid}>
          {videos.map((video, index) => (
            <SelectableCard
              key={video.videoId}
              ref={
                section === "search"
                  ? (node) => {
                      searchResults.current[index] = node;
                    }
                  : undefined
              }
              className={styles.mediaCard}
              type="button"
              selected={section === "playlist" && videoIndex === index}
              onFocus={() => setVideoChoice(index)}
              onClick={() => {
                setVideoChoice(index);
                playVideo(video);
              }}
              aria-label={`${video.title} abspielen`}
              title={<span className={styles.cardTitle}>{video.title}</span>}
              description={<span className={styles.cardDescription}>{video.channelName}</span>}
              media={<YouTubeThumbnail key={video.thumbnailUrl} src={video.thumbnailUrl} />}
            />
          ))}
        </SelectableGrid>
      ) : !loadingVideos ? (
        <ScreenState kind="empty" title={emptyMessage} />
      ) : null}
      {nextPageToken ? (
        <AccessibleButton
          type="button"
          className={styles.loadMoreButton}
          aria-pressed={section === "playlist" && videoIndex === videos.length}
          onFocus={() => setVideoChoice(videos.length)}
          onClick={loadMore}
          disabled={loadingVideos}
        >
          Weitere Videos laden
        </AccessibleButton>
      ) : null}
    </>
  );

  return (
    <>
      {!playerVisible ? (
        <ReturnButton
          onReturn={handleReturn}
          ariaLabel={
            view === "player"
              ? "Zurück zur Videoauswahl"
              : section === "home"
                ? "Zurück zum Hauptmenü"
                : "Zurück zur YouTube-Auswahl"
          }
        />
      ) : null}
      <main
        className={`${styles.youtubeApp} ${
          keyboardVisible ? styles.youtubeAppWithKeyboard : ""
        } ${view === "player" ? styles.youtubePlayerApp : ""}`}
      >
        {settingsLoading ? (
          <ScreenState kind="loading" title="YouTube wird vorbereitet …" />
        ) : settingsError && !deviceSettings ? (
          <ScreenState
            kind="error"
            title="Playlists konnten nicht geladen werden"
            description="Die Einstellungen der Companion App sind gerade nicht erreichbar."
            action={
              <AccessibleButton
                type="button"
                intent="primary"
                onClick={() => void refetchSettings()}
                icon={<AppIcon icon={IconRotateClockwise} />}
                iconReverse
              >
                Erneut versuchen
              </AccessibleButton>
            }
          />
        ) : youtubeConfigured === null ? (
          <ScreenState
            kind="offline"
            title="YouTube ist gerade nicht erreichbar"
            description={t("Versuche es bitte in einem Moment erneut.")}
          />
        ) : !youtubeConfigured ? (
          <ScreenState
            kind="info"
            title="YouTube ist noch nicht eingerichtet"
            description="Eine Betreuungsperson kann YouTube für dieses Gerät einrichten."
          />
        ) : view === "player" && selectedVideo ? (
          <section className={styles.playerView}>
            <VideoPlayerControls
              key={selectedVideo.videoId}
              isPlaying={isPlaying}
              busy={!playerReady}
              error={t(errorMessage)}
              onToggle={() =>
                sendPlayerCommand(
                  playerRef.current?.getPlayerState() === 1 ? "pauseVideo" : "playVideo",
                )
              }
              onSeek={seekVideo}
              onReturn={handleReturn}
              returnLabel="Zurück zur Videoauswahl"
              ariaLabel="Filmsteuerung"
            >
              <div ref={playerHostRef} className={styles.playerHost} />
            </VideoPlayerControls>
          </section>
        ) : section === "home" ? (
          <section className={styles.selectionView}>
            <SelectableGrid ariaLabel="YouTube-Auswahl" className={styles.videoGrid}>
              {playlists.map((playlist, index) => (
                <SelectableCard
                  key={playlist.playlistId}
                  className={styles.mediaCard}
                  type="button"
                  selected={index === homeIndex}
                  onFocus={() => setHomeChoice(index)}
                  onClick={() => openPlaylist(index)}
                  description={playlist.latestFirst && latest[playlist.playlistId]
                    ? <span className={styles.cardDescription}>Neue Folge · {latest[playlist.playlistId].title}</span> : undefined}
                  aria-label={playlist.name}
                  title={<span className={styles.cardTitle}>{playlist.name}</span>}
                  media={
                    <YouTubeThumbnail
                      key={playlistThumbnails[playlist.playlistId]}
                      src={playlistThumbnails[playlist.playlistId]}
                    />
                  }
                />
              ))}
              <SelectableCard
                className={styles.mediaCard}
                type="button"
                selected={homeIndex === playlists.length}
                onFocus={() => setHomeChoice(playlists.length)}
                onClick={openSearch}
                title={<span className={styles.cardTitle}>Videos suchen</span>}
                media={
                  <span className={styles.searchIcon} aria-hidden="true">
                    <AppIcon icon={IconSearch} />
                  </span>
                }
              />
            </SelectableGrid>
            {playlists.length === 0 ? (
              <p className={styles.playlistHint}>
                {t(
                  "Playlists können in der Companion App hinzugefügt werden. Die Videosuche kannst du bereits verwenden.",
                )}
              </p>
            ) : null}
          </section>
        ) : section === "playlist" ? (
          <section className={styles.selectionView}>
            <header className={styles.sectionHeading}>
              <div>
                <p>{selectedPlaylist?.latestFirst ? "Sendung" : "Playlist"}</p>
                <h2>{selectedPlaylist?.name || "Videos"}</h2>
              </div>
              {selectedPlaylist && latestEpisode && <AccessibleButton disabled={loadingVideos} onClick={() =>
                onNavigatePath(youtubeVideoPath(selectedPlaylist, playlists, latestEpisode.videoId))
              }>Neueste Folge</AccessibleButton>}
              {selectedPlaylist && unfinished && <AccessibleButton disabled={loadingVideos} onClick={() =>
                onNavigatePath(youtubeVideoPath(selectedPlaylist, playlists, unfinished.videoId))
              }>Weitersehen · {Math.floor(unfinished.seconds / 60)} Min.</AccessibleButton>}
            </header>
            {loadingVideos && playlistVideos.length === 0 ? (
              <ScreenState kind="loading" title="Videos werden geladen …" />
            ) : (
              renderVideoGrid(
                playlistVideos,
                "In dieser Playlist wurden keine abspielbaren Videos gefunden.",
                playlistNextPageToken,
                () => void loadMorePlaylistVideos(),
              )
            )}
          </section>
        ) : (
          <section className={styles.selectionView}>
            <header className={styles.searchHeading}>
              <Form className={styles.searchForm} onSubmit={submitSearch}>
                <div>
                  <NativeInput
                    autoFocus
                    inputMode={inputMode}
                    id="youtube-search"
                    aria-label="Videos suchen"
                    value={searchQuery}
                    maxLength={100}
                    placeholder={t("Was möchtest du sehen?")}
                    autoComplete="off"
                    onFocus={() => setKeyboardVisible(true)}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                  <AccessibleButton
                    type="submit"
                    className={styles.searchButton}
                    disabled={loadingVideos}
                    icon={<AppIcon icon={IconSearch} />}
                    iconReverse
                  >
                    Suchen
                  </AccessibleButton>
                </div>
              </Form>
            </header>
            {loadingVideos && searchVideos.length === 0 ? (
              <ScreenState kind="loading" title="Videos werden gesucht …" />
            ) : submittedQuery ? (
              renderVideoGrid(
                searchVideos,
                `Keine Videos für „${submittedQuery}“ gefunden.`,
                searchNextPageToken,
                () => void runSearch(searchNextPageToken),
              )
            ) : null}
          </section>
        )}

        {errorMessage && !playerVisible ? (
          <StatusIndicator kind="error" announce className={styles.errorMessage}>
            {t(errorMessage)}
          </StatusIndicator>
        ) : null}
      </main>
      {choosing && section === "home" && (
        <ChoiceNavigation
          label="Filme auswählen"
          title={playlists[homeIndex]?.name ?? "Videos suchen"}
          index={homeIndex}
          count={playlists.length + 1}
          onMove={setHomeChoice}
          onSelect={() => (homeIndex === playlists.length ? openSearch() : openPlaylist(homeIndex))}
        />
      )}
      {choosing && section === "playlist" && (
        <ChoiceNavigation
          label="Video auswählen"
          title={playlistVideos[videoIndex]?.title ?? "Weitere Videos laden"}
          index={videoIndex}
          count={videoCount}
          busy={loadingVideos}
          onMove={setVideoChoice}
          onSelect={() =>
            playlistVideos[videoIndex]
              ? playVideo(playlistVideos[videoIndex])
              : void loadMorePlaylistVideos()
          }
        />
      )}
      {choosing && section === "search" && !keyboardVisible && searchVideos.length > 1 && (
        <ContentNavigation
          ariaLabel="Suchergebnisse durchblättern"
          controllerEnabled={false}
          statusTitle={searchVideos[searchIndex].title}
          status={
            <span>
              {searchIndex + 1} von {searchVideos.length}
            </span>
          }
          previousDisabled={searchIndex === 0}
          nextDisabled={searchIndex === searchVideos.length - 1}
          onPrevious={() => moveToResult(searchIndex - 1)}
          onNext={() => moveToResult(searchIndex + 1)}
        />
      )}
      {keyboardVisible && view === "selection" && section === "search" ? (
        <OnScreenKeyboard
          targetLabel="YouTube-Suche"
          onPress={(value) => setSearchQuery((current) => `${current}${value}`.slice(0, 100))}
          onBackspace={() => setSearchQuery((current) => Array.from(current).slice(0, -1).join(""))}
          onClear={() => setSearchQuery("")}
          onHide={() => setKeyboardVisible(false)}
          onEnter={() => void runSearch()}
        />
      ) : null}
    </>
  );
}
