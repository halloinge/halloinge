import { useState } from "react";
import {
  ChoiceNavigation,
  DeviceShortcuts,
  SelectableCard,
  SelectableGrid,
  StatusIndicator,
} from "@/components/DeviceUI";

const choices = ["Radio", "Fotos", "Kalender"];

export default function KeyboardSelection() {
  const [index, select] = useState(0);
  const [message, setMessage] = useState("Mit den Pfeiltasten auswählen.");
  function move(to: number) {
    select(to);
    setMessage(`${choices[to]} · Mit Enter öffnen.`);
  }
  function open(to: number) {
    select(to);
    setMessage(`${choices[to]} ausgewählt. Mit Menü zurück zur ersten Karte.`);
  }
  return (
    <>
      <DeviceShortcuts back={() => move(0)} />
      <SelectableGrid ariaLabel="Anwendung auswählen">
        {choices.map((name, i) => (
          <SelectableCard
            key={name}
            title={name}
            selected={i === index}
            onFocus={() => move(i)}
            onClick={() => open(i)}
          />
        ))}
      </SelectableGrid>
      <StatusIndicator announce kind="info">
        {message}
      </StatusIndicator>
      <ChoiceNavigation
        label="Anwendungen durchblättern"
        title={choices[index]}
        index={index}
        count={choices.length}
        onMove={move}
        onSelect={() => open(index)}
      />
    </>
  );
}
