import { SettingsSidebarNoSidebar } from "components/Settings/SettingsWithSidebar";
import { useState } from "react";
import { Hint, Panel, Button, Anchor, TextArea, NativeSelect } from "ui";
import { version } from "../../../package.json";

export default function Support() {
  const [kind, setKind] = useState("Fehlermeldung");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const subject = "Hallo Inge – " + kind;
  const address = "";
  const draft = "mailto:" + address + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message.trim());
  return (
    <SettingsSidebarNoSidebar title="Hilfe & Informationen" hideHeaderRight>
      <Panel as="article">
        <h2>Fehler melden oder Idee vorschlagen</h2>
        <div data-sentry-block="">
          {preview ? <>
            <p>An den Support deiner Einrichtung</p>
            <strong>{subject}</strong>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.trim()}</p>
            <Hint>Trage im E-Mail-Entwurf die Supportadresse deiner Einrichtung ein.</Hint>
            <p><Anchor href={draft}>E-Mail-Entwurf öffnen</Anchor></p>
            <Button type="button" kind="secondary" onClick={() => setPreview(false)}>Bearbeiten</Button>
          </> : <>
            <label>Art der Rückmeldung
              <NativeSelect value={kind} onChange={event => setKind(event.target.value)}>
                <option>Fehlermeldung</option><option>Idee</option>
              </NativeSelect>
            </label>
            <TextArea labelText={kind === "Idee" ? "Was würde im Alltag helfen?" : "Was ist passiert und was hast du erwartet?"}
              autoComplete="off" value={message} maxLength={900} onChange={event => setMessage(event.target.value)} />
            <Hint>Bitte keine Namen, Gesundheitsdaten oder Zugangsdaten eintragen. Wir fügen keine Gerätedaten oder Protokolle hinzu.</Hint>
            <Button type="button" disabled={!message.trim()} onClick={() => setPreview(true)}>Vorschau</Button>
          </>}
        </div>
      </Panel>
      <Panel as="article">
        <h2>{import.meta.env.REACT_APP_NAME || "Companion"}</h2>
        <Hint>Version {import.meta.env.REACT_APP_VERSION || version}</Hint>
        <p>Hallo Inge</p>
      </Panel>
    </SettingsSidebarNoSidebar>
  );
}
