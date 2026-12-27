import { useState } from "react";
import { Button, Callout, FilePicker, Hint, Stack } from "ui";

export default function Attachments() {
  const [files, select] = useState<File[]>([]);
  const [error, setError] = useState(false);
  return (
    <Stack>
      <FilePicker
        label="Bilder auswählen"
        accept="image/jpeg,image/png"
        multiple
        onSelect={(next) => {
          const invalid = next.some((file) => !["image/jpeg", "image/png"].includes(file.type));
          setError(invalid);
          if (!invalid) select(next);
        }}
        dropHint="JPEG oder PNG · Klicken oder hier ablegen"
      >
        Bilder auswählen
      </FilePicker>
      {error && <Callout kind="error">Wähle nur JPEG- oder PNG-Bilder aus.</Callout>}
      {files.length > 0 && (
        <>
          <div role="status">{files.map((file) => file.name).join(", ")}</div>
          <Button kind="secondary" onClick={() => { select([]); setError(false); }}>
            Auswahl entfernen
          </Button>
        </>
      )}
      <Hint>Die Dateien bleiben auf diesem Gerät.</Hint>
    </Stack>
  );
}
