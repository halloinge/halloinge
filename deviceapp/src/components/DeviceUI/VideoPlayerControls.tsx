import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import ReturnButton from "@/components/MainMenu/ReturnButton";
import { DeviceShortcuts } from "./DeviceShortcuts";
import MediaTransportControls from "./MediaTransportControls";
import styles from "./videoPlayerControls.module.scss";

type VideoPlayerControlsProps = {
  children: ReactNode;
  isPlaying: boolean;
  busy?: boolean;
  error?: string;
  onToggle: () => void;
  /** Signed offset in seconds. The media adapter owns seeking and bounds. */
  onSeek: (seconds: number) => void;
  onReturn: () => void;
  returnLabel?: string;
  ariaLabel?: string;
};

/** Shared video chrome; playback sources and feature navigation stay with callers. */
export default function VideoPlayerControls({
  children, isPlaying, busy = false, error = "", onToggle, onSeek, onReturn,
  returnLabel = "Zurück zum Hauptmenü", ariaLabel = "Videosteuerung",
}: VideoPlayerControlsProps) {
  const t = useDeviceText();
  const selectionNavigation = useSelectionNavigation();
  const [controlsVisible, setControlsVisible] = useState(true);
  const [interactionVersion, setInteractionVersion] = useState(0);
  const [keyboardActive, setKeyboardActive] = useState(false);
  const visible = controlsVisible || !isPlaying || busy || Boolean(error) ||
    selectionNavigation || keyboardActive;
  const revealControls = useCallback(() => {
    setControlsVisible(true);
    setInteractionVersion(value => value + 1);
  }, []);

  useEffect(() => {
    setControlsVisible(true);
    if (!isPlaying || busy || error || keyboardActive || selectionNavigation) return;
    const timeout = window.setTimeout(() => setControlsVisible(false), 6000);
    return () => clearTimeout(timeout);
  }, [isPlaying, busy, error, keyboardActive, selectionNavigation, interactionVersion]);

  useEffect(() => {
    const onKeyDown = () => { setKeyboardActive(true); revealControls(); };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [revealControls]);

  return (
    <div className={styles.frame}
      onPointerDown={() => { setKeyboardActive(false); revealControls(); }}
      onFocusCapture={revealControls}>
      {!visible && (
        <DeviceShortcuts back={onReturn} enter={busy ? undefined : onToggle} />
      )}
      <div className={styles.media}>{children}</div>
      <div className={styles.overlay} inert={!visible} hidden={!visible}>
        <ReturnButton onReturn={onReturn} ariaLabel={returnLabel} />
        <div className={styles.controls}>
          <p className={styles.hint} role={error ? "alert" : undefined}>
            {error || (selectionNavigation ? "Mit Links und Rechts wählen, mit Auswählen bestätigen." : t("Tippe auf den Bildschirm, um die Tasten einzublenden."))}
          </p>
          <MediaTransportControls ariaLabel={ariaLabel} isPlaying={isPlaying} busy={busy}
            onToggle={() => { revealControls(); onToggle(); }}
            onSeekBackward={() => { revealControls(); onSeek(-10); }}
            onSeekForward={() => { revealControls(); onSeek(10); }} seekSeconds={10} />
        </div>
      </div>
    </div>
  );
}
