import { useEffect, useState } from "react";
import { Button, Callout, InlineLoading } from "@/components/DeviceUI/SettingsControls";
import { homeSettings } from "@/lib/homeSetup";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";

export default function SettingsRemotePage() {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof homeSettings>>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function read() {
      try {
        const next = await homeSettings();
        if (closed) return;
        setSettings(next);
        if (next.active) timer = window.setTimeout(read, 5000);
      } catch {
        if (!closed) setError(true);
      }
    }
    void read();
    return () => { closed = true; window.clearTimeout(timer); };
  }, [attempt]);

  return (
    <SettingsPagePanel headingId="remote-heading" eyebrow="Verbindung" title="Fernzugriff">
      {error ? <>
        <Callout kind="warning">Der Verbindungsstatus ist gerade nicht verfügbar.</Callout>
        <Button onClick={() => { setError(false); setSettings(undefined); setAttempt(attempt + 1); }}>Erneut versuchen</Button>
      </> : !settings ? <InlineLoading description="Verbindung wird geprüft …" /> : <>
        {settings.preview && <Callout>Lokaler Test · Das Gerät bleibt im Testbetrieb. Es wird kein öffentlicher Zugang eingerichtet.</Callout>}
        <div className={styles.description}>
          <strong role="status">{!settings.active ? "Fernzugriff ist aus" :
            settings.ready ? "Fernzugriff ist aktiv" : "Verbindung wird aufgebaut …"}</strong>
          {!settings.fixed && <p>{settings.active ? "Aktiver Relay-Server" : "Vorgesehener Relay-Server"}{' '}
            <strong>{settings.active ? settings.base : settings.previous || settings.standard}</strong></p>}
          <p>{!settings.active
            ? settings.fixed ? "Dieses Gerät ist nur im Heimnetz erreichbar." : "Für den Zugriff von unterwegs brauchst du Internet und einen Aufkleber oder Einmalcode."
            : settings.ready ? settings.needsAccount ? "Verbinde dein Handy und lege dort den Zugang für die Begleit-App an." : "Öffne die Begleit-App mit dem QR-Code und melde dich mit deinem bestehenden Konto an."
            : "Das kann einige Minuten dauern. Prüfe bei Bedarf die Internetverbindung."}</p>
          <p>{settings.needsAccount ? "Dein lokales Profil bleibt erhalten. Nur die Begleit-App braucht ein Konto." : "Dein Konto und dein Profil bleiben auf diesem Gerät."}</p>
        </div>
        <div className={styles.actions}>
          {!settings.fixed && <Button kind={settings.active ? "secondary" : "primary"} onClick={() => location.assign("/home-start#remote")}>
            {settings.active ? "Fernzugriff ändern" : "Fernzugriff einrichten"}
          </Button>}
          {settings.ready &&
            <Button kind={settings.active || settings.fixed ? "primary" : "secondary"} onClick={() => location.assign("/home-start#phone")}>
              {settings.active ? "Handy verbinden" : "Handy im Heimnetz verbinden"}
            </Button>}
        </div>
      </>}
    </SettingsPagePanel>
  );
}
