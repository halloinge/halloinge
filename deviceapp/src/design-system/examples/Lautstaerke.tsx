import { useState } from "react";
import { ActionGroup, ScreenTitle, VolumeControl } from "@/components/DeviceUI";

export default function Volume() {
  const [percent, setPercent] = useState(50);

  return (
    <>
      <ScreenTitle as="h2" aria-live="polite">
        {percent === 0 ? "Ton aus" : `Lautstärke ${percent} %`}
      </ScreenTitle>
      <ActionGroup ariaLabel="Radio-Lautstärke">
        <VolumeControl
          source="Radio"
          percent={percent}
          onAdjust={(delta) => setPercent((old) => Math.max(0, Math.min(100, old + delta)))}
        />
      </ActionGroup>
    </>
  );
}
