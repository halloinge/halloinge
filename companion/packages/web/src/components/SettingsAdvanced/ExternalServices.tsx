import React, { useEffect, useRef, useState } from "react";
import { Link, Redirect, useParams } from "react-router-dom";
import { IconArrowLeft, IconBrandOpenai, IconBrandSpotify, IconBrandYoutube, IconCloud, IconPhone, IconWaveSine } from "@tabler/icons-react";
import { Actions, Anchor, Button, Hint, LoadError, Panel, Stack, TextInput } from "ui";
import { AppIcon } from "ui/AppIcon";
import HelmetTitle from "components/HelmetMeta/HelmetTitle";
import useAccount from "helpers/useAccount";
import { identityRequest } from "helpers/identityRequest";
import styles from "./styles.module.scss";

const providers = {
  openai: {
    name: "OpenAI", icon: IconBrandOpenai, purpose: "Sprachassistent, Vorlesen und Bilderkennung",
    link: "https://platform.openai.com/api-keys",
  },
  openweathermap: {
    name: "OpenWeatherMap", icon: IconCloud, purpose: "Aktuelles Wetter und Vorhersage",
    link: "https://home.openweathermap.org/api_keys",
  },
  youtube: {
    name: "YouTube", icon: IconBrandYoutube, purpose: "Videos und Playlists suchen",
    link: "https://console.cloud.google.com/apis/credentials",
  },
  elevenlabs: {
    name: "ElevenLabs", icon: IconWaveSine, purpose: "Sprachausgabe mit ElevenLabs",
    link: "https://elevenlabs.io/app/settings/api-keys",
  },
  spotify: {
    name: "Spotify", icon: IconBrandSpotify, purpose: "Playlists suchen und Spotify verbinden",
    link: "https://developer.spotify.com/dashboard",
  },
  twilio: {
    name: "Twilio", icon: IconPhone, purpose: "Telefonate über eine Twilio-Rufnummer",
    link: "https://console.twilio.com/",
  },
};
const keyPattern = /^[A-Za-z0-9._~-]{8,512}$/;
const secretPattern = /^[!-~]{8,512}$/;
type Field = { key: string; label: string; pattern: RegExp; format?: string };
const groups: Partial<Record<keyof typeof providers, Field[]>> = {
  spotify: [
    { key: "clientId", label: "Client ID", pattern: keyPattern },
    { key: "clientSecret", label: "Client Secret", pattern: secretPattern },
  ],
  twilio: [
    { key: "accountSid", label: "Account SID", pattern: /^AC[a-fA-F0-9]{32}$/, format: "AC" },
    { key: "authToken", label: "Auth Token", pattern: secretPattern },
    { key: "apiKeySid", label: "API Key SID", pattern: /^SK[a-fA-F0-9]{32}$/, format: "SK" },
    { key: "apiKeySecret", label: "API Key Secret", pattern: secretPattern },
    { key: "twimlAppSid", label: "TwiML App SID", pattern: /^AP[a-fA-F0-9]{32}$/, format: "AP" },
  ],
};
const labels = {
  missing: "Nicht eingerichtet", saved: "Schlüssel gespeichert",
  partial: "Unvollständig eingerichtet", environment: "Vom Betreiber vorgegeben", unavailable: "Status nicht verfügbar",
};
type Service = {
  id: keyof typeof providers;
  source: keyof typeof labels;
  locked?: string[];
  saved?: boolean;
  redirectUri?: string;
  webhookBaseUrl?: string;
};
const results = {
  ok: "Verbindung erfolgreich.",
  denied: "Der Anbieter hat die Anfrage abgelehnt. Prüfe die Zugangsdaten und Berechtigungen.",
  limit: "Das Anfragelimit ist erreicht. Versuche es später erneut.",
  unavailable: "Der Anbieter ist gerade nicht erreichbar.",
};

function CallbackInfo({ service }: { service: Service }) {
  if (service.id === "spotify") return (
    <Hint>
      {service.redirectUri ? <>
        Trage diese Redirect URI im Spotify Dashboard ein.
        <code className={styles.callback}>{service.redirectUri}</code>
      </> : "Für die Anmeldung fehlt eine gültige Redirect URI in der Serverkonfiguration. "}
      Verbinde das Spotify-Konto anschließend im jeweiligen Profil.
    </Hint>
  );
  if (service.id !== "twilio") return null;
  const base = service.webhookBaseUrl;
  return (
    <Hint>
      Twilio muss die Webhooks über eine öffentliche HTTPS-Adresse erreichen können.
      Der Verbindungstest prüft nur die Zugangsdaten und die TwiML App.
      {base?.startsWith("https://") ? <>
        <br />Voice Request URL der TwiML App (POST)
        <code className={styles.callback}>{base}/v1/telephony/twilio/outgoing</code>
        Voice Webhook der Rufnummer (POST)
        <code className={styles.callback}>{base}/v1/telephony/twilio/incoming</code>
      </> : " Für diese Installation ist noch keine HTTPS-Adresse konfiguriert."}
      {" "}Hinterlege die Rufnummer im jeweiligen Profil.
    </Hint>
  );
}

export function ServicePanel({ service: initial }: { service: Service }) {
  const [service, setService] = useState(initial);
  const { id } = service;
  const { name, icon, purpose, link } = providers[id];
  const { source, locked = [] } = service;
  const fields: Field[] = groups[id] ?? [{ key: "key", label: "API-Schlüssel für " + name, pattern: keyPattern }];
  const saved = source === "saved" || service.saved;
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  function switchMode(next: typeof mode) {
    setMode(next);
    setMessage("");
  }

  async function submit(action: "save" | "remove" | "test") {
    const draft: Record<string, string> = {};
    if (mode === "edit") {
      for (const { key, label, pattern, format } of fields) {
        if (locked.includes(key)) continue;
        const input = inputs.current[key];
        const value = input?.value.trim() || "";
        if (!pattern.test(value)) {
          setMessage(format
            ? `Die ${label} beginnt mit ${format}, gefolgt von 32 hexadezimalen Zeichen.`
            : `Bitte fülle das Feld „${label}“ vollständig und ohne Leerzeichen aus.`);
          input?.focus();
          return;
        }
        draft[key] = value;
      }
    }
    setPending(true);
    setMessage("");
    try {
      const values = mode !== "edit" ? {} : groups[id] ? { credentials: draft } : draft;
      const response = await identityRequest("provider-keys", { provider: id, action, ...values });
      if (action === "test") {
        const outcome = results[response.result as keyof typeof results] ?? results.unavailable;
        setMessage(outcome + (mode === "edit" && response.result === "ok" ? " Zum Übernehmen noch speichern." : ""));
      } else {
        setService({ id, ...response });
        setMode("view");
        setMessage(action === "save" ? "Gespeichert. Neue Anfragen verwenden diese Zugangsdaten." : "Schlüssel entfernt.");
      }
    } catch {
      setMessage("Anfrage fehlgeschlagen. Prüfe die Verbindung und lade die Seite erneut.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel as="section" aria-labelledby={id + "-title"}>
      <div className={styles.serviceTitle}>
        <span className={styles.icon} aria-hidden="true"><AppIcon icon={icon} /></span>
        <div>
          <h2 id={id + "-title"}>{name}</h2>
          <Hint>{purpose}</Hint>
        </div>
      </div>
      {(mode === "edit" || (mode === "view" && source !== "missing")) && <CallbackInfo service={service} />}
      {mode === "view" && <>
        <strong>{labels[source]}</strong>
        {source === "environment" && <Hint>Diese Zugangsdaten können nur in der Serverkonfiguration geändert werden.</Hint>}
        {source === "unavailable" && <Hint>Prüfe die Verbindung zum Gerät und lade die Seite erneut.</Hint>}
        <Actions>
          {(source === "missing" || source === "partial" || source === "saved") && (
            <Button disabled={pending} onClick={() => switchMode("edit")}>
              {saved ? "Ersetzen" : "Einrichten"}
            </Button>
          )}
          {(source === "saved" || source === "environment") && (
            <Button kind="secondary" disabled={pending} onClick={() => void submit("test")}>Verbindung testen</Button>
          )}
          {saved && (
            <Button kind="danger--secondary" disabled={pending} onClick={() => switchMode("remove")}>Entfernen</Button>
          )}
        </Actions>
      </>}
      {mode === "edit" && <>
        <Hint>
          <Anchor href={link} target="_blank" rel="noreferrer">Schlüssel bei {name} erstellen</Anchor>
          {id === "youtube" && " und die YouTube Data API v3 aktivieren."}
          {saved && " Beim Speichern werden die bisher eingetragenen Zugangsdaten ersetzt."}
        </Hint>
        {fields.map(({ key, label }) => locked.includes(key)
          ? <Hint key={key}>{label} wird vom Betreiber vorgegeben.</Hint>
          : <TextInput key={key} ref={element => { inputs.current[key] = element; }} labelText={label}
              type="password" autoComplete="off" spellCheck={false} autoCapitalize="none"
              disabled={pending} onChange={() => setMessage("")} />
        )}
        <Actions>
          <Button disabled={pending} onClick={() => void submit("save")}>Speichern</Button>
          <Button kind="secondary" disabled={pending} onClick={() => void submit("test")}>Verbindung testen</Button>
          <Button kind="ghost" disabled={pending} onClick={() => switchMode("view")}>Abbrechen</Button>
        </Actions>
      </>}
      {mode === "remove" && <>
        <p>Gespeicherte Zugangsdaten für {name} entfernen? Vorgaben des Betreibers bleiben erhalten.</p>
        <Actions>
          <Button kind="danger" disabled={pending} onClick={() => void submit("remove")}>Schlüssel entfernen</Button>
          <Button kind="secondary" disabled={pending} onClick={() => switchMode("view")}>Abbrechen</Button>
        </Actions>
      </>}
      {(pending || message) && <p role="status">{pending ? "Bitte warten …" : message}</p>}
    </Panel>
  );
}

function Services() {
  const [services, setServices] = useState<Service[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    identityRequest("provider-keys").then(({ services }) => {
      if (current) setServices(services);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt]);
  if (failed) return <LoadError title="Dienste konnten nicht geladen werden" onReload={() => {
    setFailed(false);
    setAttempt(value => value + 1);
  }} />;
  if (!services) return <p role="status">Dienste werden geladen …</p>;
  return <Stack>{services.filter(({ id }) => Object.hasOwn(providers, id)).map(service => <ServicePanel key={service.id} service={service} />)}</Stack>;
}

export default function ExternalServices() {
  const { organization } = useParams<{ organization: string }>();
  const account = useAccount();
  const back = "/" + organization + "/advanced";
  if (!account.manageProviderKeys) return <Redirect to={back} />;
  return (
    <main className={styles.wrapper}>
      <HelmetTitle>Externe Dienste</HelmetTitle>
      <div className={styles.inner}>
        <Link className={styles.back} to={back}><AppIcon icon={IconArrowLeft} /> Einstellungen</Link>
        <header className={styles.title}>
          <h1>Externe Dienste</h1>
          <p>Die Schlüssel gelten für alle Profile dieser Installation. Das Gerät speichert deine Eingaben verschlüsselt. Danach kannst du sie nur ersetzen oder entfernen.</p>
          <p>Bei der Nutzung können Kosten beim jeweiligen Anbieter entstehen.</p>
        </header>
        <Services />
      </div>
    </main>
  );
}
