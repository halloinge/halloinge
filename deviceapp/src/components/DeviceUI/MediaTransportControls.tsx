import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNextFilled,
  IconPlayerTrackPrevFilled,
  IconRotateClockwise,
} from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import type { ReactNode } from "react";
import { AccessibleButton } from "@/components/AccessibleButton";
import ActionGroup from "./ActionGroup";
import styles from "./mediaTransportControls.module.scss";

type MediaTransportControlsProps = {
  ariaLabel: string;
  isPlaying?: boolean;
  busy?: boolean;
  onPrevious?: () => void;
  onSeekBackward?: () => void;
  onSeekForward?: () => void;
  seekSeconds?: number;
  onNext?: () => void;
  onToggle?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onRestart?: () => void;
  onStop?: () => void;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  stopDisabled?: boolean;
  additionalActions?: ReactNode;
  className?: string;
};

export default function MediaTransportControls({
  ariaLabel,
  isPlaying,
  busy = false,
  onPrevious,
  onSeekBackward,
  onSeekForward,
  seekSeconds = 10,
  onNext,
  onToggle,
  onPlay,
  onPause,
  onRestart,
  onStop,
  previousDisabled,
  nextDisabled,
  stopDisabled,
  additionalActions,
  className,
}: MediaTransportControlsProps) {
  return (
    <ActionGroup ariaLabel={ariaLabel} className={[styles.controls, className].filter(Boolean).join(" ")}>
      {onPrevious ? (
        <AccessibleButton
          type="button"
          onClick={onPrevious}
          disabled={busy || previousDisabled}
          aria-label="Vorheriger Titel"
          icon={<AppIcon icon={IconPlayerSkipBackFilled} />}
          iconReverse
        >
          Vorheriger
        </AccessibleButton>
      ) : null}

      {onSeekBackward ? (
        <AccessibleButton type="button" onClick={onSeekBackward} disabled={busy}
          icon={<AppIcon icon={IconPlayerTrackPrevFilled} />} iconReverse>
          {seekSeconds} Sek. zurück
        </AccessibleButton>
      ) : null}

      {onToggle ? (
        <AccessibleButton
          type="button"
          intent="primary"
          onClick={onToggle}
          busy={busy}
          busyLabel="Bitte warten …"
          role="enter"
          aria-label={isPlaying ? "Wiedergabe pausieren" : "Wiedergabe starten"}
          icon={<AppIcon icon={isPlaying ? IconPlayerPauseFilled : IconPlayerPlayFilled} />}
          iconReverse
        >
          {isPlaying ? "Pause" : "Abspielen"}
        </AccessibleButton>
      ) : (
        <>
          {onPlay ? (
            <AccessibleButton
              type="button"
              intent="primary"
              role={!isPlaying ? "enter" : undefined}
              onClick={onPlay}
              disabled={busy}
              icon={<AppIcon icon={IconPlayerPlayFilled} />}
              iconReverse
            >
              Abspielen
            </AccessibleButton>
          ) : null}
          {onPause ? (
            <AccessibleButton
              type="button"
              role={isPlaying ? "enter" : undefined}
              onClick={onPause}
              disabled={busy}
              icon={<AppIcon icon={IconPlayerPauseFilled} />}
              iconReverse
            >
              Pause
            </AccessibleButton>
          ) : null}
        </>
      )}

      {onSeekForward ? (
        <AccessibleButton type="button" onClick={onSeekForward} disabled={busy}
          icon={<AppIcon icon={IconPlayerTrackNextFilled} />}>
          {seekSeconds} Sek. vor
        </AccessibleButton>
      ) : null}

      {onNext ? (
        <AccessibleButton
          type="button"
          onClick={onNext}
          disabled={busy || nextDisabled}
          aria-label="Nächster Titel"
          icon={<AppIcon icon={IconPlayerSkipForwardFilled} />}
        >
          Nächster
        </AccessibleButton>
      ) : null}

      {onRestart ? (
        <AccessibleButton
          type="button"
          onClick={onRestart}
          disabled={busy}
          icon={<AppIcon icon={IconRotateClockwise} />}
          iconReverse
        >
          Von vorn
        </AccessibleButton>
      ) : null}

      {onStop ? (
        <AccessibleButton
          type="button"
          intent="danger"
          role={!onToggle && !onPlay && !onPause ? "enter" : undefined}
          onClick={onStop}
          disabled={busy || stopDisabled}
          aria-label="Wiedergabe stoppen"
          icon={<AppIcon icon={IconPlayerStopFilled} />}
          iconReverse
        >
          Stoppen
        </AccessibleButton>
      ) : null}
      {additionalActions}
    </ActionGroup>
  );
}
