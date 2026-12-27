import { IconVolume } from "@tabler/icons-react";
import { AppIcon, AccessibleButton } from "@/components/DeviceUI";
import { useDeviceControl } from "@/components/DeviceControl";
import { useSpotifyPlayback } from "@/components/Spotify";
import styles from "./musicVolumeSidebar.module.scss";

export type PlayingAudioSource = "radio" | "spotify";

export default function MusicVolumeSidebar({
  onOpenSource,
}: {
  onOpenSource: (source: PlayingAudioSource) => void;
}) {
  const { radioState } = useDeviceControl();
  const { playback } = useSpotifyPlayback();
  const radioPlaying = radioState.playbackState === "playing";
  const spotifyPlaying = Boolean(playback.trackName && !playback.paused);
  const source: PlayingAudioSource | null = radioPlaying
    ? "radio"
    : spotifyPlaying
      ? "spotify"
      : null;

  if (!source) return null;
  const sourceLabel = source === "radio" ? "Radio" : "Spotify";

  return (
    <aside className={styles.sidebar} aria-label="Aktive Audiowiedergabe">
      <AccessibleButton
        type="button"
        className={styles.sourceButton}
        onClick={() => onOpenSource(source)}
        aria-label={`${sourceLabel}-Wiedergabe öffnen`}
      >
        <AppIcon icon={IconVolume} />
        <strong>{sourceLabel}</strong>
        <span>Öffnen</span>
      </AccessibleButton>
    </aside>
  );
}
