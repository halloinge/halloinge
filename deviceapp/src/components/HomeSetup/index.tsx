import { lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconDeviceTablet, IconDeviceMobile, IconQrcode, IconWifi } from "@tabler/icons-react";
import {
  AccessibleButton, AppIcon, Button, Callout, DeferredScreen, InlineLoading, ReturnButton,
  ScreenState, ScreenTitle, Select, StatusIndicator, TextInput,
} from "@/components/DeviceUI";
import { saveDeviceCredential } from "@/lib/devicePairing";
import { homeSettings, setupRequest, type HomeStatus } from "@/lib/homeSetup";
import Network from "./Network";
import Phone from "./Phone";
import SetupForm from "./SetupForm";
import styles from "./setup.module.scss";

const StickerScanner = lazy(() => import("./StickerScanner"));
type Step = "boot" | "choose" | "network" | "profile" | "phoneChoice" | "connection" |
  "scanner" | "scanned" | "applying" | "phone" | "success" | "unlock" | "resume";
const wifi = !!window.avatarmedikiShell?.wifi;
const leave = (path: string) => {
  sessionStorage.removeItem("inge.remote");
  location.replace(path);
};
const open = () => leave("/");
const menu = () => leave("/menu");
function enterSettings(ticket: string) {
  sessionStorage.setItem("inge.maintenance", ticket);
  location.replace("/menu");
}
const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

export default function HomeSetup() {
  const entry = location.hash;
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof homeSettings>>>();
  const [step, setStep] = useState<Step>("boot");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState<Record<string, string>>({});
  const [afterWifi, setAfterWifi] = useState<"choose" | "phoneChoice" | "phone">("choose");
  const [wifiConnected, setWifiConnected] = useState(false);
  const [afterUnlock, setAfterUnlock] = useState<"phone" | "connection" | "menu">(
    entry === "#phone" ? "phone" : entry === "#remote" ? "connection" : "menu",
  );
  const [server, setServer] = useState("");
  const [customAddress, setCustomAddress] = useState("");
  const relay = server || customAddress.trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/$/, "");
  const registered = !!relay && (settings?.previous === relay || !!settings?.relays?.includes(relay));
  const [sticker, setSticker] = useState("");
  const [retry, setRetry] = useState(0);
  const page = useRef<HTMLElement>(null);

  const go = useCallback((next: Step, message = "") => {
    setError(message);
    setStep(next);
  }, []);

  useEffect(() => {
    const node = page.current;
    if (node) {
      node.scrollTop = 0;
      node.focus({ preventScroll: true });
    }
  }, [step]);

  useEffect(() => {
    if (!done || step === "success" || step === "applying") return;
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(open, step === "resume" && !entry ? 8000 : 300000);
    };
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [done, step, entry]);

  const complete = useCallback(async (status: HomeStatus) => {
    if (status.phase === "collect") {
      saveDeviceCredential(status.credential, status.hardware);
      await setupRequest("saved", { deviceId: status.credential.deviceId });
    }
    const current = await homeSettings();
    if (status.phase === "done" && current.needsAccount) {
      setSettings(current);
      go("resume", "Die Einladung ist abgelaufen. Bitte verbinde das Handy erneut.");
      return;
    }
    setSettings(current);
    setDone(true);
    setPerson({});
    go("success");
  }, [go]);

  useEffect(() => {
    let closed = false;
    async function boot() {
      for (let i = 0; !closed; i++) {
        try {
          const current = await homeSettings();
          const status = await setupRequest("status");
          if (closed) return;
          setSettings(current);
          setServer(current.previous || current.standard);
          if (status.phase === "collect") return await complete(status);
          if (status.phase === "done") {
            setDone(true);
            if (entry === "#settings" && current.canUnlock && current.localProfile && !current.pin) {
              const { ticket } = await setupRequest("unlock");
              if (!closed) enterSettings(ticket);
              return;
            }
            if ((entry === "#settings" || (entry && current.locked)) && current.canUnlock) return go("unlock");
            if (entry === "#remote" && !current.fixed) return go("connection");
            if (entry === "#phone") return go("phone");
            return go("resume");
          }
          if (status.phase !== "saving") {
            if (current.pending) return go("profile");
            if (status.phase !== "start") return go("phone");
            if (current.active && current.fixed && wifi) {
              setAfterWifi("phone");
              return go("network");
            }
            if (current.active) return go("phone");
            return go("choose");
          }
        } catch {
          if (i >= 7 && !closed) setError("Inge startet noch. Die Einrichtung geht automatisch weiter.");
        }
        await sleep(1200);
      }
    }
    void boot();
    return () => { closed = true; };
  }, [complete, go, retry, entry]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await task(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Bitte versuche es erneut."); }
    finally { setBusy(false); }
  }

  async function configure(input: Record<string, string>, next: Step) {
    const before = step;
    go("applying");
    try {
      const { base } = await setupRequest("configure", input);
      // Changing the auth origin restarts the local API and the gateway.
      for (let i = 0; i < 60; i++) {
        try {
          const current = await homeSettings();
          if (current.base === base && (await setupRequest("status")).phase !== "saving") {
            setSettings(current);
            setServer(current.previous || current.standard);
            setCustomAddress("");
            go(next);
            return;
          }
        } catch { /* Wait for the new listener. */ }
        await sleep(1000);
      }
      location.reload();
    } catch (cause) {
      go(before === "scanned" ? "connection" : before);
      throw cause;
    }
  }

  const scanCancelled = useCallback((message?: string) => {
    setSticker("");
    go("connection", message);
  }, [go]);
  const scanned = useCallback((code: string) => { setSticker(code); go("scanned"); }, [go]);
  const activate = (code: string) => {
    setSticker("");
    void run(() => configure({
      mode: server === settings?.standard ? "standard" : "custom",
      server: server || customAddress, code,
    }, done && !settings?.needsAccount ? "resume" : "phone"));
  };
  const cancelPhone = (next: Step) => void run(async () => {
    if (!done || settings?.needsAccount) await setupRequest("cancel");
    go(next);
  });
  const manage = (next: "phone" | "connection") => {
    setAfterUnlock(next);
    go(settings?.pin ? "unlock" : next);
  };

  let back: (() => void) | undefined;
  let content: ReactNode;
  if (!settings || step === "boot") {
    content = error ? <Button id="retry" onClick={() => { setError(""); setRetry(retry + 1); }}>Erneut versuchen</Button> :
      <InlineLoading description="Inge startet …" />;
  } else switch (step) {
    case "choose":
      content = <>
        <ScreenTitle>Inge einrichten</ScreenTitle>
        <p>Direkt am Gerät geht es ohne Konto und ohne WLAN. {settings.active && !settings.fixed
          ? "Dabei wird der Fernzugriff ausgeschaltet." : "Die Begleit-App kannst du später in den Einstellungen verbinden."}</p>
        <div className={styles.choices}>
          <AccessibleButton id="direct" intent="primary" iconReverse icon={<AppIcon icon={IconDeviceTablet} />}
            onClick={() => go("profile")}>Am Gerät</AccessibleButton>
          <AccessibleButton id="pair" iconReverse icon={<AppIcon icon={IconDeviceMobile} />}
            onClick={() => {
              setAfterWifi("phoneChoice");
              go(settings.active ? "phone" : wifi ? "network" : "phoneChoice");
            }}>Am Handy</AccessibleButton>
        </div>
        {wifiConnected && <StatusIndicator announce kind="success">WLAN verbunden</StatusIndicator>}
        {wifi && <Button kind="tertiary" icon={<AppIcon icon={IconWifi} />} onClick={() => {
          setAfterWifi("choose");
          go("network");
        }}>WLAN einrichten</Button>}
      </>;
      break;
    case "network":
      back = () => go("choose");
      content = <Network next={() => {
        setWifiConnected(true);
        go(afterWifi);
      }} />;
      break;
    case "phoneChoice":
      back = () => go(wifi ? "network" : "choose");
      content = <>
        <ScreenTitle>Handy verbinden</ScreenTitle>
        <p>Für die Begleit-App brauchst du ein Konto. Du legst es nach dem Zahlenvergleich auf dem Handy an.</p>
        {!settings.fixed && <Button id="options" onClick={() => go("connection")}>Fernzugriff einrichten</Button>}
        <Button id="localOnly" kind={settings.fixed ? "primary" : "secondary"} disabled={busy}
          onClick={() => settings.base === "local" ? go("phone") : void run(() => configure({ mode: "local" }, "phone"))}>
          Nur im Heimnetz verbinden
        </Button>
        <Button kind="tertiary" onClick={() => go("profile")}>Ohne Handy am Gerät einrichten</Button>
      </>;
      break;
    case "profile":
      if (!settings.pending) back = () => go("choose");
      content = <>
        <ScreenTitle>Wer nutzt Inge?</ScreenTitle>
        <p>Ein Spitzname reicht. Das Profil bleibt auf diesem Gerät.</p>
        <SetupForm id="profile" submit="Einrichtung abschließen" busy={busy} onSubmit={data => {
          if (!data.firstName.trim()) return setError("Bitte gib einen Vornamen ein.");
          setPerson({ firstName: data.firstName, lastName: data.lastName });
          void run(async () => {
            if (settings.base !== "local" && !settings.fixed) await configure({ mode: "local" }, "applying");
            try {
              await setupRequest("profile", data);
              await complete(await setupRequest("status"));
            } catch (cause) { go("profile"); throw cause; }
          });
        }}>
          <TextInput name="firstName" labelText="Vorname" defaultValue={person.firstName} maxLength={60} required />
          <TextInput name="lastName" labelText="Nachname (optional)" defaultValue={person.lastName} maxLength={60} />
          {settings.pending && settings.pin && <TextInput name="pin" labelText="Bisherige Geräte-PIN" type="password"
            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />}
        </SetupForm>
      </>;
      break;
    case "applying":
      content = <InlineLoading description="Inge übernimmt die Einstellungen …" />;
      break;
    case "connection":
      back = done ? menu : () => go(settings.active ? "choose" : "phoneChoice");
      content = <>
        <ScreenTitle>Fernzugriff</ScreenTitle>
        {settings.active && <StatusIndicator kind="success">Fernzugriff über {settings.base}</StatusIndicator>}
        <p>{registered ? "Dieses Gerät ist dort schon freigeschaltet. Du brauchst keinen neuen Code." :
          settings.preview ? "Für den lokalen Test gilt der Code TEST-TEST-TEST-TEST." :
          "Scanne den Aufkleber oder gib den Einmalcode des gewählten Relays ein."}</p>
        <SetupForm id="activate" submit={registered ? "Verbinden" : "Fernzugriff aktivieren"} submitId="activateButton"
          busy={busy} hasFields={!server || !registered} onSubmit={({ code }) => activate(code?.trim() || "")}>
          <Select id="relay" labelText="Relay-Server" value={server} onChange={event => {
            setServer(event.currentTarget.value);
            setError("");
          }}>
            <option value={settings.standard}>Hallo Inge ({settings.standard})</option>
            {(settings.relays ?? [settings.previous]).map(host => host && host !== settings.standard &&
              <option key={host} value={host}>{host}</option>)}
            <option value="">Eigenes Relay</option>
          </Select>
          {!server && <TextInput id="server" name="server" labelText="Relay-Adresse" defaultValue={customAddress}
            onInput={event => setCustomAddress(event.currentTarget.value)} maxLength={234} placeholder="relay.beispiel.de"
            autoCapitalize="none" spellCheck={false} required
            helperText="Gib nur die Domain eines vertrauenswürdigen Relays an." />}
          {!registered && <>
            <TextInput key={relay} id="accessCode" name="code" labelText="Einmalcode" maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX"
              autoCapitalize="characters" spellCheck={false} required />
            <Button kind="secondary" icon={<AppIcon icon={IconQrcode} />} id="scanSticker" disabled={!relay}
              onClick={() => go("scanner")}>QR-Aufkleber scannen</Button>
          </>}
        </SetupForm>
        {settings.active && <Button id="localOnly" kind="secondary" disabled={busy}
          onClick={() => void run(() => configure({ mode: "local" }, done ? "resume" : "choose"))}>Fernzugriff ausschalten</Button>}
      </>;
      break;
    case "scanner":
      back = () => scanCancelled();
      content = <DeferredScreen onReturn={back}><StickerScanner onRead={scanned} onCancel={scanCancelled} /></DeferredScreen>;
      break;
    case "scanned":
      back = () => scanCancelled();
      content = <>
        <ScreenTitle>Aufkleber erkannt</ScreenTitle>
        <p>Mit deiner Bestätigung wird der Fernzugriff über <strong id="scanServer">{relay}</strong> aktiviert.</p>
        <div className={styles.actions}>
          <Button id="discardSticker" kind="secondary" onClick={back}>Abbrechen</Button>
          <Button id="useSticker" onClick={() => activate(sticker)}>Fernzugriff aktivieren</Button>
        </div>
      </>;
      break;
    case "phone":
      back = () => cancelPhone(done ? "resume" : "choose");
      content = <Phone settings={settings} login={done && !settings.needsAccount}
        onComplete={complete} onBack={back} options={settings.fixed ? undefined : () => cancelPhone("connection")} />;
      break;
    case "success":
      content = <ScreenState kind="success" headingLevel={1} title="Alles ist bereit"
        description={settings.needsAccount ? "Dein Profil ist auf diesem Gerät gespeichert. Du kannst Inge jetzt ohne Anmeldung nutzen." : "Dein Handy ist mit Inge verbunden."}
        action={<AccessibleButton id="open" role="enter" intent="primary" onClick={open}>Inge öffnen</AccessibleButton>} />;
      break;
    case "resume":
      content = <>
        <ScreenTitle>Willkommen zurück</ScreenTitle>
        <StatusIndicator kind="info"><span id="currentMode">{settings.active ? "Fernzugriff über " + settings.base : "Nur lokal"}</span></StatusIndicator>
        <AccessibleButton id="continue" intent="primary" onClick={open}>Inge öffnen</AccessibleButton>
        <div className={styles.actions}>
          {!settings.fixed && <Button id="manage" kind="secondary" onClick={() => manage("connection")}>Fernzugriff ändern</Button>}
          <Button id="showLogin" kind="secondary" onClick={() => manage("phone")}>Handy verbinden</Button>
        </div>
      </>;
      break;
    case "unlock":
      back = menu;
      content = <>
        <ScreenTitle>Einstellungen öffnen</ScreenTitle>
        <p>{settings.pin ? "Gib die Geräte-PIN ein." : "Melde dich mit dem Konto der Ersteinrichtung an."} Die Einstellungen bleiben fünf Minuten geöffnet.</p>
        <SetupForm id="unlockForm" submit="Einstellungen öffnen" submitId="unlockButton" busy={busy} onSubmit={data => void run(async () => {
          const { ticket, access } = await setupRequest("unlock", data);
          if (access) sessionStorage.setItem("inge.remote", access);
          if (afterUnlock !== "menu") {
            setSettings(await homeSettings());
            go(afterUnlock);
          } else enterSettings(ticket);
        })}>
          {settings.pin ? <TextInput labelText="Geräte-PIN" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /> : <>
            <TextInput labelText="E-Mail-Adresse" name="email" type="email" maxLength={254} required />
            <TextInput labelText="Passwort" name="password" type="password" maxLength={128} required />
          </>}
        </SetupForm>
      </>;
      break;
  }

  return <main className={styles.page} tabIndex={-1} ref={page} aria-label="Inge einrichten">
    <div className={styles.top}>
      {back && !busy && <ReturnButton inline onReturn={back} ariaLabel="Zurück" />}
      {settings?.preview && <span className={styles.preview}>Lokaler Test · WLAN und Fernzugriff simuliert</span>}
    </div>
    <section key={step} className={step === "phone" ? styles.phone : styles.step} id={step}>
      {error && <Callout kind="warning">{error}</Callout>}
      {content}
    </section>
  </main>;
}
