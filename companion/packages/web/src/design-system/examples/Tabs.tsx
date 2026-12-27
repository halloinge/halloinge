import { useState } from "react";
import { Stack, Tab, Tabs, Pressable } from "ui";

export default function DeviceTabs() {
  const tabs = ["Übersicht", "Bedienung", "Verbindung"];
  const [current, setCurrent] = useState(0);
  return (
    <Stack>
      <Tabs aria-label="Gerät">
        {tabs.map((label, index) => (
          <Tab
            key={label}
            label={label}
            selected={current === index}
            renderAnchor={() => (
              <Pressable type="button" id={`device-tab-${index}`} aria-controls="device-panel">
                {label}
              </Pressable>
            )}
            onClick={() => setCurrent(index)}
            onKeyDown={(event) => {
              const next = {
                ArrowRight: (index + 1) % tabs.length,
                ArrowLeft: (index + tabs.length - 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setCurrent(next);
              document.getElementById(`device-tab-${next}`)?.focus();
            }}
          />
        ))}
      </Tabs>
      <div
        id="device-panel"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`device-tab-${current}`}
      >
        {["Tablet im Wohnzimmer", "Direkt öffnen", "Mit WLAN verbunden"][current]}
      </div>
    </Stack>
  );
}
