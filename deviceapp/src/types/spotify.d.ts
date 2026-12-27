declare namespace Spotify {
  type PlayerError = { message: string };

  type WebPlaybackImage = {
    url: string;
    height?: number;
    width?: number;
  };

  type WebPlaybackTrack = {
    id: string | null;
    uri: string;
    name: string;
    duration_ms: number;
    artists: Array<{ name: string; uri: string; url?: string }>;
    album: {
      name: string;
      uri: string;
      images: WebPlaybackImage[];
    };
  };

  type WebPlaybackState = {
    context: { uri: string; metadata: Record<string, unknown> | null };
    duration: number;
    paused: boolean;
    position: number;
    track_window: {
      current_track: WebPlaybackTrack;
      next_tracks: WebPlaybackTrack[];
      previous_tracks: WebPlaybackTrack[];
    };
  };

  type PlayerInit = {
    name: string;
    getOAuthToken: (callback: (token: string) => void) => void;
    volume?: number;
  };

  class Player {
    constructor(options: PlayerInit);
    addListener(
      event: "ready",
      callback: (value: { device_id: string }) => void,
    ): boolean;
    addListener(
      event: "not_ready",
      callback: (value: { device_id: string }) => void,
    ): boolean;
    addListener(
      event: "player_state_changed",
      callback: (state: WebPlaybackState | null) => void,
    ): boolean;
    addListener(
      event:
        | "initialization_error"
        | "authentication_error"
        | "account_error"
        | "playback_error",
      callback: (error: PlayerError) => void,
    ): boolean;
    connect(): Promise<boolean>;
    disconnect(): void;
    activateElement(): Promise<void>;
    getCurrentState(): Promise<WebPlaybackState | null>;
    setVolume(volume: number): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    nextTrack(): Promise<void>;
    previousTrack(): Promise<void>;
  }
}

interface Window {
  Spotify?: typeof Spotify;
  onSpotifyWebPlaybackSDKReady?: () => void;
}
