import { useState } from "react";
import { SwitchRow, StatusIndicator } from "@/components/DeviceUI";

export default function SoundSettings() {
  const [sound, setSound] = useState(true);
  return (
    <div className="grid w-full max-w-xl gap-4">
      <SwitchRow
        checked={sound}
        onChange={setSound}
        label="Tastentöne"
        description="Ein kurzer Ton bestätigt jede Berührung."
      />
      <StatusIndicator announce kind={sound ? "success" : "neutral"}>
        {sound ? "Tastentöne eingeschaltet" : "Tastentöne ausgeschaltet"}
      </StatusIndicator>
    </div>
  );
}
