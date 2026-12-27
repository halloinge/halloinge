import { useEffect } from "react";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { configuredDeviceUiSettings } from "@/lib/deviceUi";
import { applyAudioOutput } from "@/lib/audioDevices";
import { useDeviceControl } from "../DeviceControl";
import { useGlobal } from "../Wrapper/GlobalProvider";

/** One listener also covers portalled dialogs and settings buttons. */
export default function ButtonSounds() {
  const { data: settings } = useGetDeviceSettingsQuery();
  const { buttonSounds } = configuredDeviceUiSettings(settings?.deviceUi);
  const { playbackVolumePercent, isMuted } = useDeviceControl();
  const { globalSettings } = useGlobal();
  const outputDeviceId = globalSettings?.audioOutputDeviceId || "";

  useEffect(() => {
    if (!buttonSounds || isMuted || playbackVolumePercent <= 0) return;
    let context: AudioContext | null = null;
    let outputReady: Promise<void> | null = null;
    let disposed = false;

    const play = async () => {
      const pressedAt = Date.now();
      try {
        // Create/resume within the click gesture to satisfy browser audio policy.
        if (!context || context.state === "closed") {
          context = new AudioContext();
          outputReady = applyAudioOutput(context, outputDeviceId).catch(() => undefined);
        }
        await Promise.all([context.resume(), outputReady]);
        // Never replay a queued click later, or after muting/disabling the sound.
        if (disposed || Date.now() - pressedAt > 200 || context.state !== "running") return;
        const tone = context.createOscillator();
        const gain = context.createGain();
        const now = context.currentTime;
        tone.type = "sine";
        tone.frequency.setValueAtTime(680, now);
        tone.frequency.exponentialRampToValueAtTime(440, now + 0.055);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.055 * playbackVolumePercent / 100, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        tone.connect(gain);
        gain.connect(context.destination);
        tone.onended = () => { tone.disconnect(); gain.disconnect(); };
        tone.start(now);
        tone.stop(now + 0.065);
      } catch {
        // Optional feedback must never interfere with the button's action.
      }
    };

    const onClick = (event: MouseEvent) => {
      const button = event.target instanceof Element
        ? event.target.closest('button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]')
        : null;
      if (!button || button.matches(":disabled") ||
        button.closest('[inert], [aria-disabled="true"], [aria-busy="true"]')) return;
      void play();
    };
    // Click (not pointerdown) means swiping over a button produces no tone.
    document.addEventListener("click", onClick, true);
    return () => {
      disposed = true;
      document.removeEventListener("click", onClick, true);
      if (context && context.state !== "closed") void context.close().catch(() => undefined);
    };
  }, [buttonSounds, isMuted, playbackVolumePercent, outputDeviceId]);

  return null;
}
