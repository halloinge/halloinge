import { useState } from "react";
import { Button, Modal, TextArea } from "@/components/DeviceUI";

export default function EditNote() {
  const [saved, setSaved] = useState("Willkommen!");
  const [draft, setDraft] = useState(saved);
  const [open, setOpen] = useState(false);
  return (
    <>
      <p role="status">{saved}</p>
      <Button
        onClick={() => {
          setDraft(saved);
          setOpen(true);
        }}
      >
        Text bearbeiten
      </Button>
      <Modal
        open={open}
        title="Startbildschirm"
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button kind="secondary" onClick={() => setDraft(saved)}>
              Zurücksetzen
            </Button>
            <Button
              disabled={!draft.trim()}
              onClick={() => {
                setSaved(draft);
                setOpen(false);
              }}
            >
              Speichern
            </Button>
          </>
        }
      >
        <TextArea
          rows={4}
          labelText="Begrüßung"
          value={draft}
          helperText="Der Text ist auf dem Startbildschirm zu sehen."
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
      </Modal>
    </>
  );
}
