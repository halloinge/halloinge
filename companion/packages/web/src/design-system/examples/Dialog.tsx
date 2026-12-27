import { useState } from "react";
import { Actions, Button, ConfirmAction, InlineLoading } from "ui";

export default function RemoveContact() {
  const [removed, setRemoved] = useState(false);
  if (removed)
    return (
      <Actions>
        <InlineLoading success description="Kontakt entfernt." />
        <Button kind="secondary" onClick={() => setRemoved(false)}>
          Beispiel zurücksetzen
        </Button>
      </Actions>
    );

  return (
    <ConfirmAction
      kind="danger--secondary"
      heading="Anna Berg entfernen?"
      description="Anna kann über dieses Gerät nicht mehr angerufen werden."
      confirmLabel="Kontakt entfernen"
      onConfirm={() => setRemoved(true)}
    >
      Kontakt entfernen
    </ConfirmAction>
  );
}
