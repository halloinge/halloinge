import type { DeviceAssistantView } from "./types";
import type { SpotifyPlaybackSnapshot } from "../Spotify";

export type DeviceStatus = {
  app: DeviceAssistantView;
  activeApplication: { id: string; label: string } | null;
  audio: {
    volumePercent: number;
    muted: boolean;
    radio: { stationId: string | null; stationName: string | null; playbackState: string };
  };
  media: {
    spotify: { available: boolean; playbackState: "playing" | "paused" | "idle" | "unavailable"; title: string | null; artist: string | null };
    youtube: { title: string | null; playbackState: "unknown" | "idle" };
  };
  brightness: { available: boolean; percent: number | null };
  activity: { cameraActive: boolean; callPhase: string; assistantActive: boolean };
};

/** Explicit projection: never publish generic screen state or patient/contact data. */
export function spotifyStatus(playback: SpotifyPlaybackSnapshot, available: boolean): DeviceStatus["media"]["spotify"] {
  return {
    available,
    playbackState: !available ? "unavailable" : !playback.trackName ? "idle" : playback.paused ? "paused" : "playing",
    title: playback.trackName,
    artist: playback.artistName,
  };
}
