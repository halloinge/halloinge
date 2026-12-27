import { useState } from "react";
import { Actions, Button, LoadError, Empty, Tag } from "ui";

export default function Retry() {
  const [step, setStep] = useState(0);
  if (!step)
    return (
      <Empty
        title="Noch kein Gerät"
        button={<Button onClick={() => setStep(1)}>Gerät hinzufügen</Button>}
      >
        Verbinde dein erstes Gerät.
      </Empty>
    );
  if (step === 1)
    return (
      <LoadError
        title="Verbindung fehlgeschlagen"
        retryLabel="Erneut versuchen"
        onReload={() => setStep(2)}
      >
        Prüfe, ob das Gerät eingeschaltet ist.
      </LoadError>
    );
  return (
    <Actions>
      <Tag type="success">Verbunden</Tag>
      <Button kind="ghost" onClick={() => setStep(0)}>
        Beispiel zurücksetzen
      </Button>
    </Actions>
  );
}
