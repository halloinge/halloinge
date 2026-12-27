import { useState } from "react";
import { Button, Callout, Checkbox, TextInput, Select, Form } from "@/components/DeviceUI";

export default function SettingsForm() {
  const [name, setName] = useState("Wohnzimmer");
  const [saved, setSaved] = useState(false);
  return (
    <Form
      onChange={() => setSaved(false)}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) setSaved(true);
      }}
    >
      <TextInput
        labelText="Gerätename"
        required
        value={name}
        aria-invalid={!name.trim()}
        onChange={(event) => setName(event.currentTarget.value)}
        helperText={
          name.trim()
            ? "Dieser Name erscheint in der Geräteliste."
            : "Bitte einen Namen eingeben."
        }
      />
      <Select labelText="Bildschirmtastatur" defaultValue="auto">
        <option value="auto">Automatisch</option>
        <option value="web">Web-Tastatur</option>
        <option value="system">Systemtastatur</option>
      </Select>
      <Checkbox labelText="Tastentöne aktivieren" />
      <Button type="submit" disabled={!name.trim() || saved}>
        Speichern
      </Button>
      {saved && <Callout>Einstellungen gespeichert.</Callout>}
    </Form>
  );
}
