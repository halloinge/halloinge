import { useState } from "react";
import { IconPlus, IconRefresh } from "@tabler/icons-react";
import { Stack, Actions, Button, Link } from "ui";

export default function ButtonActions() {
  const [message, setMessage] = useState("");
  return (
    <Stack>
      <Actions>
        <Button
          icon={<IconPlus size={18} />}
          iconReverse
          onClick={() => setMessage("Termin hinzugefügt.")}
        >
          Neuer Termin
        </Button>
        <Button kind="secondary" onClick={() => setMessage("Änderungen verworfen.")}>
          Abbrechen
        </Button>
        <Button
          kind="tertiary"
          icon={<IconRefresh size={18} />}
          aria-label="Aktualisieren"
          onClick={() => setMessage("Liste aktualisiert.")}
        />
        <Link href="#Formular">Zum Formular</Link>
        <Button disabled>Speichern</Button>
      </Actions>
      <small role="status">{message}</small>
    </Stack>
  );
}
