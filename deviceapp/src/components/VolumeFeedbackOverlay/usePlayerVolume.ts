import { useCallback, useEffect, useRef, useState } from "react";
import { useDeviceControl } from "../DeviceControl";

const FEEDBACK_DURATION_MS = 2_500;

export function usePlayerVolume() {
  const { effectiveVolumePercent, changeVolume, volumeError } = useDeviceControl();
  const [volumeFeedbackPercent, setVolumeFeedbackPercent] = useState<
    number | null
  >(null);
  const timeoutRef = useRef<number | null>(null);

  const showVolumeFeedback = useCallback((percent: number) => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }

    setVolumeFeedbackPercent(percent);
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      setVolumeFeedbackPercent(null);
    }, FEEDBACK_DURATION_MS);
  }, []);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    },
    [],
  );

  const onAdjust = async (delta: number) => {
    const result = await changeVolume(delta);
    if (result.ok) showVolumeFeedback(result.effectiveVolumePercent);
  };

  return {
    controls: { percent: effectiveVolumePercent, onAdjust },
    feedback: { percent: volumeFeedbackPercent, error: volumeError },
  };
}
