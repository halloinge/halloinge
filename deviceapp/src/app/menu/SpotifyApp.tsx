import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useState } from "react";
import { IconMusic, IconRotateClockwise } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  AccessibleButton,
  ChoiceNavigation,
  ChoicePanel,
  ActionGroup,
  MediaTransportControls,
  VolumeControl,
  ReturnButton,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  SplitDetailLayout,
  StatusIndicator,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useSpotifyPlayback } from "@/components/Spotify";
import VolumeFeedbackOverlay from "@/components/VolumeFeedbackOverlay";
import { usePlayerVolume } from "@/components/VolumeFeedbackOverlay/usePlayerVolume";
import styles from "./spotifyApp.module.scss";

function timeLabel(value: number) {
  const seconds = Math.max(0, Math.floor(value / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type SpotifyAppProps = {
  view: "selection" | "player";
  onReturn: () => void;
  onOpenPlayer: () => void;
  onOpenSelection: () => void;
};

export default function SpotifyApp({
  view,
  onReturn,
  onOpenPlayer,
  onOpenSelection,
}: SpotifyAppProps) {
  const t = useDeviceText();
  const volume = usePlayerVolume();
  const {
    playlists,
    settingsLoading,
    settingsError,
    spotifyConfigured,
    accountConnected,
    playerLoading,
    playback,
    errorMessage,
    playPlaylist,
    togglePlayback,
    nextTrack,
    previousTrack,
    stopPlayback,
    refresh,
    retrySettings,
  } = useSpotifyPlayback();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("spotify")) return;
    url.searchParams.delete("spotify");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    void refresh().catch(() => undefined);
  }, [refresh]);

  const runNext = useCallback(async () => {
    const result = await nextTrack();
    return result.ok ? { message: result.message } : { ok: false as const, error: result.error };
  }, [nextTrack]);
  const runPrevious = useCallback(async () => {
    const result = await previousTrack();
    return result.ok ? { message: result.message } : { ok: false as const, error: result.error };
  }, [previousTrack]);

  const playPlaylistNumber = useCallback(
    async ({ number }: Record<string, unknown>) => {
      const index = Number(number) - 1;
      const playlist = playlists[index];
      if (!Number.isInteger(index) || !playlist) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: `Nenne bitte eine Playlist-Nummer zwischen 1 und ${playlists.length}.`,
          },
        };
      }
      const result = await playPlaylist(playlist.playlistId);
      if (!result.ok) return result;
      onOpenPlayer();
      return {
        message: result.message,
        state: { playlist: playlist.name, playbackState: "playing" },
      };
    },
    [onOpenPlayer, playPlaylist, playlists],
  );

  const runTogglePlayback = useCallback(async () => {
    const result = await togglePlayback();
    return result.ok ? { message: result.message } : { ok: false as const, error: result.error };
  }, [togglePlayback]);

  const runStopPlayback = useCallback(async () => {
    const result = await stopPlayback();
    if (result.ok) onOpenSelection();
    return result.ok ? { message: result.message } : { ok: false as const, error: result.error };
  }, [onOpenSelection, stopPlayback]);

  useRegisterActiveAppControls({
    id: "spotify",
    label: "Spotify",
    back:
      view === "player"
        ? () => {
            onOpenSelection();
            return { message: "Die Playlist-Auswahl wird angezeigt." };
          }
        : undefined,
    next: runNext,
    previous: runPrevious,
    actions: [
      ...(accountConnected && playlists.length > 0
        ? [
            {
              id: "play_playlist",
              description: "Spielt eine freigegebene sichtbare Playlist anhand ihrer Nummer ab.",
              endAssistantSession: true,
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
              execute: playPlaylistNumber,
            },
          ]
        : []),
      ...(playback.trackName
        ? [
            {
              id: "toggle_playback",
              description: "Pausiert die aktuelle Spotify-Wiedergabe oder setzt sie fort.",
              endAssistantSession: playback.paused,
              execute: runTogglePlayback,
            },
            {
              id: "stop_playback",
              description: "Stoppt die aktuelle Spotify-Wiedergabe.",
              execute: runStopPlayback,
            },
          ]
        : []),
    ],
    getState: () => ({
      connected: accountConnected === true,
      currentPlaylist:
        playlists.find((playlist) => playlist.playlistId === playback.playlistId)?.name || null,
      currentTrack: playback.trackName,
      currentArtist: playback.artistName,
      playbackState: playback.trackName ? (playback.paused ? "paused" : "playing") : "idle",
      view,
      availablePlaylists: playlists.map((playlist, index) => ({
        number: index + 1,
        name: playlist.name,
      })),
    }),
  });

  const currentPlaylist = playlists.find((playlist) => playlist.playlistId === playback.playlistId);
  const showPlayer = accountConnected && playback.trackName;
  const showPlaylistChooser = !showPlayer || view === "selection";
  const playerViewVisible = Boolean(showPlayer && view === "player");

  const selectPlaylist = useCallback(
    async (playlistId: string) => {
      const result = await playPlaylist(playlistId);
      if (result.ok) onOpenPlayer();
    },
    [onOpenPlayer, playPlaylist],
  );

  const [choice, setChoice] = useState<string>();
  const index = Math.max(
    0,
    playlists.findIndex((p) => p.playlistId === choice),
  );
  const selected = playlists[index];

  const stop = useCallback(async () => {
    const result = await stopPlayback();
    if (result.ok) onOpenSelection();
  }, [onOpenSelection, stopPlayback]);

  return (
    <>
      <VolumeFeedbackOverlay {...volume.feedback} />
      <ReturnButton
        onReturn={playerViewVisible ? onOpenSelection : onReturn}
        ariaLabel={playerViewVisible ? "Zurück zur Playlist-Auswahl" : "Zurück zum Hauptmenü"}
      />
      <main className={styles.spotifyApp}>
        {settingsLoading ? (
          <ScreenState kind="loading" title="Spotify wird vorbereitet …" />
        ) : settingsError ? (
          <ScreenState
            kind="error"
            title="Playlists konnten nicht geladen werden"
            description="Die Einstellungen der Companion App sind gerade nicht erreichbar."
            action={
              <AccessibleButton
                type="button"
                intent="primary"
                onClick={retrySettings}
                icon={<AppIcon icon={IconRotateClockwise} />}
                iconReverse
              >
                Erneut versuchen
              </AccessibleButton>
            }
          />
        ) : spotifyConfigured === null || accountConnected === null ? (
          <ScreenState
            kind="offline"
            title="Spotify ist gerade nicht erreichbar"
            description={t("Versuche es bitte in einem Moment erneut.")}
          />
        ) : !spotifyConfigured ? (
          <ScreenState
            kind="info"
            title="Spotify ist noch nicht eingerichtet"
            description="Eine Betreuungsperson kann Spotify für dieses Gerät einrichten."
          />
        ) : playlists.length === 0 ? (
          <ScreenState
            kind="empty"
            title="Keine Playlist freigegeben"
            description="Eine Betreuungsperson kann Playlists in der Companion App auswählen."
          />
        ) : !accountConnected ? (
          <ScreenState
            kind="info"
            icon={<AppIcon icon={IconMusic} />}
            title="Spotify ist noch nicht verbunden"
            description={t(
              "Eine Betreuungsperson kann dein Spotify-Konto in der Companion App verbinden.",
            )}
          />
        ) : showPlaylistChooser ? (
          <ChoicePanel title="Playlist auswählen">
            <SelectableGrid ariaLabel="Spotify-Playlists">
              {playlists.map((playlist, position) => (
                <SelectableCard
                  key={playlist.playlistId}
                  type="button"
                  selected={index === position}
                  onFocus={() => setChoice(playlist.playlistId)}
                  onClick={() => {
                    setChoice(playlist.playlistId);
                    void selectPlaylist(playlist.playlistId);
                  }}
                  busy={playerLoading}
                  title={playlist.name}
                  aria-label={`${playlist.name} abspielen`}
                  media={
                    playlist.artworkUrl ? (
                      <img src={playlist.artworkUrl} alt="" />
                    ) : (
                      <span className={styles.playlistArtwork} aria-hidden="true">
                        <AppIcon icon={IconMusic} />
                        <small>{String(position + 1).padStart(2, "0")}</small>
                      </span>
                    )
                  }
                />
              ))}
            </SelectableGrid>
          </ChoicePanel>
        ) : (
          <section className={styles.playerView}>
            <SplitDetailLayout
              aria-label="Aktuelle Wiedergabe"
              visual={
                playback.artworkUrl ? (
                  <img src={playback.artworkUrl} alt="" className={styles.currentArtwork} />
                ) : (
                  <span className={styles.currentArtworkFallback} aria-hidden="true">
                    <AppIcon icon={IconMusic} />
                  </span>
                )
              }
              contentClassName={styles.playerDetails}
            >
              <div className={styles.trackCopy}>
                <p>{currentPlaylist?.name || "Freigegebene Playlist"}</p>
                <h2>{playback.trackName}</h2>
                <span>{playback.artistName}</span>
              </div>
              <div className={styles.progress}>
                <progress
                  max={Math.max(1, playback.durationMs)}
                  value={Math.min(playback.positionMs, playback.durationMs)}
                  aria-label="Wiedergabefortschritt"
                />
                <div>
                  <span>{timeLabel(playback.positionMs)}</span>
                  <span>{timeLabel(playback.durationMs)}</span>
                </div>
              </div>
              <MediaTransportControls
                ariaLabel="Spotify-Wiedergabe"
                isPlaying={!playback.paused}
                busy={playerLoading}
                onPrevious={() => void previousTrack()}
                onToggle={() => void togglePlayback()}
                onNext={() => void nextTrack()}
                onStop={() => void stop()}
                stopDisabled={playback.paused}
              />
              <ActionGroup className={styles.sourceControls} ariaLabel="Spotify-Lautstärke">
                <VolumeControl source="Spotify" {...volume.controls} />
              </ActionGroup>
            </SplitDetailLayout>
          </section>
        )}

        {errorMessage ? (
          <StatusIndicator kind="error" announce className={styles.errorMessage}>
            {errorMessage}
          </StatusIndicator>
        ) : null}
      </main>
      {showPlaylistChooser &&
        !settingsLoading &&
        !settingsError &&
        spotifyConfigured &&
        accountConnected &&
        selected && (
          <ChoiceNavigation
            label="Playlist auswählen"
            title={selected.name}
            index={index}
            count={playlists.length}
            onMove={(i) => setChoice(playlists[i].playlistId)}
            busy={playerLoading}
            onSelect={() => void selectPlaylist(selected.playlistId)}
          />
        )}
    </>
  );
}
