import { useState } from "react";
import {
  AccessibleButton,
  DeviceShortcuts,
  ReturnButton,
  ScreenTitle,
  SelectableCard,
  SelectableGrid,
} from "@/components/DeviceUI";

export default function Phone() {
  const [name, setName] = useState("Anna");
  const [detail, setDetail] = useState(false);
  const [calling, setCalling] = useState(false);
  if (!detail)
    return (
      <SelectableGrid ariaLabel="Kontakte">
        <DeviceShortcuts
          previous={() => setName("Anna")}
          next={() => setName("Emil")}
          enter={() => setDetail(true)}
        />
        {["Anna", "Emil"].map((contact) => (
          <SelectableCard
            key={contact}
            title={contact}
            selected={name === contact}
            onFocus={() => setName(contact)}
            media={contact[0]}
            description="Kontakt ansehen"
            onClick={() => {
              setName(contact);
              setDetail(true);
            }}
          />
        ))}
      </SelectableGrid>
    );
  return (
    <>
      <ReturnButton
        inline
        ariaLabel="Zurück zu den Kontakten"
        onReturn={() => {
          setDetail(false);
          setCalling(false);
        }}
      />
      <ScreenTitle as="h2">{calling ? `Anruf bei ${name}` : name}</ScreenTitle>
      <AccessibleButton
        type="button"
        role="enter"
        intent={calling ? "danger" : "primary"}
        onClick={() => setCalling(!calling)}
      >
        {calling ? "Auflegen" : "Anrufen"}
      </AccessibleButton>
    </>
  );
}
