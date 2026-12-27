import { createContext, useContext } from "react";

export type SpotifyPlaylist = {
  playlistId: string;
  name: string;
  artworkUrl: string | null;
};

export type SpotifyPlaybackSnapshot = {
  playlistId: string | null;
  trackName: string | null;
  artistName: string | null;
  artworkUrl: string | null;
  durationMs: number;
  positionMs: number;
  paused: boolean;
};

export type SpotifyActionResult =
  | { ok: true; message: string }
  | { ok: false; error: { code: string; message: string } };

export type SpotifyPlaybackContextValue = {
  playlists: SpotifyPlaylist[];
  settingsLoading: boolean;
  settingsError: boolean;
  spotifyConfigured: boolean | null;
  accountConnected: boolean | null;
  playerReady: boolean;
  playerLoading: boolean;
  playback: SpotifyPlaybackSnapshot;
  errorMessage: string | null;
  playPlaylist: (playlistId: string) => Promise<SpotifyActionResult>;
  togglePlayback: () => Promise<SpotifyActionResult>;
  resumePlayback: () => Promise<SpotifyActionResult>;
  pausePlayback: () => Promise<SpotifyActionResult>;
  nextTrack: () => Promise<SpotifyActionResult>;
  previousTrack: () => Promise<SpotifyActionResult>;
  stopPlayback: () => Promise<SpotifyActionResult>;
  refresh: () => Promise<void>;
  retrySettings: () => void;
};

export const SpotifyPlaybackContext =
  createContext<SpotifyPlaybackContextValue | null>(null);

export function useSpotifyPlayback() {
  const context = useContext(SpotifyPlaybackContext);
  if (!context) {
    throw new Error(
      "useSpotifyPlayback muss innerhalb eines SpotifyPlaybackProvider verwendet werden."
    );
  }
  return context;
}
