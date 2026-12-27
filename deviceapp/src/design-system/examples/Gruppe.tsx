import { useState } from "react";
import { ScreenState, SettingsGroup, SwitchRow } from "@/components/DeviceUI";

export default function CameraSettings() {
  const [enabled, setEnabled] = useState(false);
  return (
    <SettingsGroup title="Videobild">
      <SwitchRow
        checked={enabled}
        onChange={setEnabled}
        label="Beispielbild anzeigen"
        description="Die Vorschau verwendet ein gespeichertes Bild."
      />
      {enabled ? (
        <img
          className="h-48 w-full rounded-control object-cover"
          alt="Blumengarten"
          src="/photos/blumengarten.jpg"
        />
      ) : (
        <ScreenState
          compact
          kind="empty"
          title="Die Vorschau ist ausgeschaltet."
          description="Schalten Sie das Beispielbild oben ein."
        />
      )}
    </SettingsGroup>
  );
}
