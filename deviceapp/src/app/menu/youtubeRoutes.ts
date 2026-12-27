export type YouTubeRoutePlaylist = {
  playlistId: string;
  name: string;
};

export type YouTubeRoute =
  | { kind: "overview" }
  | { kind: "search" }
  | { kind: "search-video"; videoId: string }
  | { kind: "playlist"; playlistSegment: string }
  | { kind: "playlist-video"; playlistSegment: string; videoId: string };

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PATH_PREFIX = "/menu/youtube";
const RESERVED_PLAYLIST_SEGMENTS = new Set(["search"]);

function normalizedPathname(pathname: string) {
  return pathname.replace(/\/+$/, "") || "/";
}

function playlistSlug(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("de-DE")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  return slug || "playlist";
}

export function playlistRouteSegment(
  playlist: YouTubeRoutePlaylist,
  playlists: YouTubeRoutePlaylist[],
) {
  let base = playlistSlug(playlist.name);
  if (RESERVED_PLAYLIST_SEGMENTS.has(base)) {
    base = `${base}-playlist`;
  }

  const matchingPlaylists = playlists.filter((candidate) => {
    let candidateBase = playlistSlug(candidate.name);
    if (RESERVED_PLAYLIST_SEGMENTS.has(candidateBase)) {
      candidateBase = `${candidateBase}-playlist`;
    }
    return candidateBase === base;
  });
  const duplicateIndex = matchingPlaylists.findIndex(
    (candidate) => candidate.playlistId === playlist.playlistId,
  );

  if (duplicateIndex <= 0) return base;
  const suffix = `-${duplicateIndex + 1}`;
  return `${base.slice(0, 80 - suffix.length).replace(/-+$/g, "")}${suffix}`;
}

export function playlistFromRouteSegment(
  playlists: YouTubeRoutePlaylist[],
  segment: string,
) {
  return (
    playlists.find(
      (playlist) => playlistRouteSegment(playlist, playlists) === segment,
    ) ?? null
  );
}

export function youtubeOverviewPath() {
  return YOUTUBE_PATH_PREFIX;
}

export function youtubeSearchPath() {
  return `${YOUTUBE_PATH_PREFIX}/search`;
}

export function youtubePlaylistPath(
  playlist: YouTubeRoutePlaylist,
  playlists: YouTubeRoutePlaylist[],
) {
  return `${YOUTUBE_PATH_PREFIX}/${playlistRouteSegment(playlist, playlists)}`;
}

export function youtubeVideoPath(
  playlist: YouTubeRoutePlaylist,
  playlists: YouTubeRoutePlaylist[],
  videoId: string,
) {
  return `${youtubePlaylistPath(playlist, playlists)}/${videoId}`;
}

export function youtubeSearchVideoPath(videoId: string) {
  return `${youtubeSearchPath()}/${videoId}`;
}

export function youtubeRouteFromPathname(
  pathname: string,
): YouTubeRoute | null {
  const normalized = normalizedPathname(pathname);
  if (normalized === YOUTUBE_PATH_PREFIX) return { kind: "overview" };

  const segments = normalized.split("/").filter(Boolean);
  if (segments[0] !== "menu" || segments[1] !== "youtube") return null;

  if (segments.length === 3 && segments[2] === "search") {
    return { kind: "search" };
  }
  if (
    segments.length === 4 &&
    segments[2] === "search" &&
    VIDEO_ID_PATTERN.test(segments[3])
  ) {
    return { kind: "search-video", videoId: segments[3] };
  }
  if (segments.length === 3 && /^[a-z0-9][a-z0-9-]{0,79}$/.test(segments[2])) {
    return { kind: "playlist", playlistSegment: segments[2] };
  }
  if (
    segments.length === 4 &&
    /^[a-z0-9][a-z0-9-]{0,79}$/.test(segments[2]) &&
    VIDEO_ID_PATTERN.test(segments[3])
  ) {
    return {
      kind: "playlist-video",
      playlistSegment: segments[2],
      videoId: segments[3],
    };
  }

  return null;
}

export function youtubeParentPath(route: YouTubeRoute) {
  if (route.kind === "playlist-video") {
    return `${YOUTUBE_PATH_PREFIX}/${route.playlistSegment}`;
  }
  if (route.kind === "search-video") return youtubeSearchPath();
  if (route.kind === "playlist" || route.kind === "search") {
    return youtubeOverviewPath();
  }
  return "/menu";
}
