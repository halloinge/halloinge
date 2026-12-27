import { useState } from "react";
import { IconMicrophone, IconMusic } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { DeviceShortcuts, SelectableCard, SelectableGrid, ScreenTitle } from "@/components/DeviceUI";

export default function Stations() {
  const [selected, setSelected] = useState("Musik");
  return (
    <>
      <ScreenTitle as="h2">Sender wählen</ScreenTitle>
      <SelectableGrid ariaLabel="Radiosender">
        <DeviceShortcuts previous={() => setSelected("Musik")} next={() => setSelected("Kultur")} />
        {["Musik", "Kultur"].map((name) => (
          <SelectableCard
            key={name}
            title={name}
            selected={selected === name}
            aria-pressed={selected === name}
            media={<AppIcon icon={name === "Musik" ? IconMusic : IconMicrophone} />}
            onClick={() => setSelected(name)}
          />
        ))}
      </SelectableGrid>
      <p role="status">Ausgewählt ist {selected}.</p>
    </>
  );
}
