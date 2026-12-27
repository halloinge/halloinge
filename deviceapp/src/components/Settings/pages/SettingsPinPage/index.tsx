import { useState } from "react";
import { Button, Callout, ScreenState, TextInput } from "@/components/DeviceUI";
import SetupForm from "@/components/HomeSetup/SetupForm";
import { setupRequest } from "@/lib/homeSetup";
import SettingsPagePanel from "../SettingsPagePanel";

type Props = {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  onBack: () => void;
};

export default function SettingsPinPage({ enabled, onChange, onBack }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save({ pin, repeat }: Record<string, string>) {
    if (!enabled && pin !== repeat) {
      setError("Die PINs stimmen nicht überein. Bitte prüfe beide Eingaben.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (enabled) {
        await setupRequest("removepin", { pin });
        sessionStorage.removeItem("inge.remote");
      } else {
        const { access } = await setupRequest("setpin", { pin });
        sessionStorage.setItem("inge.remote", access);
      }
      onChange(!enabled);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bitte versuche es erneut.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) return <ScreenState kind="success" headingLevel={1}
    title={enabled ? "Geräte-PIN gespeichert" : "Geräte-PIN entfernt"}
    description={enabled ? "Beim nächsten Öffnen der Einstellungen brauchst du die PIN." : "Die Einstellungen lassen sich wieder ohne PIN öffnen."}
    action={<Button onClick={onBack}>Zurück zu den Einstellungen</Button>} />;

  return <SettingsPagePanel headingId="pin-heading" eyebrow="Einstellungen" title="Geräte-PIN">
    <p>{enabled
      ? "Die PIN schützt deine Einstellungen. Gib die aktuelle PIN ein, wenn du den Schutz entfernen möchtest."
      : "Du kannst die Einstellungen mit sechs Ziffern schützen. Inge startet weiterhin ohne PIN."}</p>
    {error && <Callout kind="warning">{error}</Callout>}
    <SetupForm id="pinForm" submit={enabled ? "PIN entfernen" : "PIN speichern"} busy={busy} onSubmit={save}>
      <TextInput name="pin" labelText={enabled ? "Aktuelle Geräte-PIN" : "Neue PIN mit 6 Ziffern"}
        type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
      {!enabled && <TextInput name="repeat" labelText="PIN wiederholen" type="password"
        inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />}
    </SetupForm>
  </SettingsPagePanel>;
}
