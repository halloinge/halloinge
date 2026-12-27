import { useEffect, useState } from "react";
import { Anchor, Button, Callout, Disclosure, DisclosureTrigger, InlineLoading, ScreenTitle, SplitDetailLayout } from "@/components/DeviceUI";
import { phoneLink, setupRequest, type HomeSettings, type HomeStatus } from "@/lib/homeSetup";
import styles from "./setup.module.scss";

async function fingerprint() {
  const response = await fetch("/omat.crt", { cache: "no-store" });
  if (!response.ok) throw Error();
  const pem = (await response.text()).replace(/-----[^-]+-----|\s/g, "");
  const bytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, n => n.toString(16).padStart(2, "0")).join(":").toUpperCase();
}

function Trust({ origin }: { origin: string }) {
  const [hash, setHash] = useState("");
  return <Disclosure onToggle={event => {
    if (event.currentTarget.open && !hash) void fingerprint().then(setHash).catch(() => setHash("Zertifikat nicht verfügbar."));
  }}>
    <DisclosureTrigger>Mein Handy zeigt eine Warnung</DisclosureTrigger>
    <p>Überspringe keine Warnung. Lade das Zertifikat unter {origin.replace("https:", "http:")}/omat.crt auf das Handy. Vertraue ihm nur, wenn der ganze SHA-256-Fingerabdruck übereinstimmt.</p>
    <code>{hash}</code>
  </Disclosure>;
}

type Props = {
  settings: HomeSettings;
  login: boolean;
  onComplete: (state: HomeStatus) => Promise<void>;
  onBack: () => void;
  options?: () => void;
};

export default function Phone({ settings, login, onComplete, onBack, options }: Props) {
  const [state, setState] = useState<HomeStatus>();
  const [image, setImage] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    let closed = false;
    let timer: number;
    let shown = "";
    async function qr(invite?: string) {
      const url = phoneLink(settings, invite);
      if (url === shown) return;
      const { default: QRCode } = await import("qrcode");
      const data = await QRCode.toDataURL(url, { margin: 4, width: 650, errorCorrectionLevel: "M" });
      if (closed) return;
      shown = url;
      setImage(data);
      setLink(url);
    }
    let started = false;
    async function poll() {
      try {
        if (login) return await qr();
        let current = await setupRequest("status");
        if (closed) return;
        if (current.phase === "collect" || (current.phase === "done" && started)) return await onComplete(current);
        if (!started && (current.phase === "start" || current.phase === "done")) {
          current = { phase: "start", ...await setupRequest("invite") };
          if (closed) return;
        }
        setState(current);
        if (current.phase === "start") {
          if (current.connecting) {
            started = false;
            shown = "";
            setImage("");
          } else if (current.invite && current.until) {
            await qr(current.invite);
            started = true;
            setSeconds(Math.max(0, Math.ceil((current.until - Date.now()) / 1000)));
          } else {
            setImage("");
            return;
          }
        } else started = true;
        setError("");
        if (!closed) timer = window.setTimeout(poll, 1100);
      } catch (cause) {
        if (!closed) setError(cause instanceof Error ? cause.message : "Verbindung unterbrochen.");
      }
    }
    void poll();
    return () => { closed = true; window.clearTimeout(timer); };
  }, [settings, login, attempt, onComplete]);

  const retry = () => { setError(""); setState(undefined); setImage(""); setAttempt(n => n + 1); };
  if (error) return <><Callout kind="warning">{error}</Callout><Button onClick={retry}>Erneut versuchen</Button></>;
  if (state?.phase === "compare") return <>
    <ScreenTitle>Ist die Zahl gleich?</ScreenTitle>
    <output id="number" className={styles.number}>{state.number}</output>
    <p>Vergleiche die Zahl auf beiden Bildschirmen. Bestätige nur, wenn beide übereinstimmen.</p>
    <div className={styles.actions}>
      <Button kind="secondary" onClick={onBack} disabled={approving}>Ablehnen</Button>
      <Button id="approve" disabled={approving} onClick={async () => {
        setApproving(true);
        try { await setupRequest("approve", { request: state.request }); }
        catch { setError("Die Anfrage ist abgelaufen. Bitte starte erneut."); }
        finally { setApproving(false); }
      }}>Ja, Handy verbinden</Button>
    </div>
  </>;
  if (state?.phase === "approved") return <>
    <ScreenTitle>Handy verbunden</ScreenTitle>
    <p>{settings.needsAccount ? "Lege auf dem Handy den Zugang für dein vorhandenes Profil an." : "Lege auf dem Handy dein Konto und dein Profil an."}</p>
    <Button kind="secondary" onClick={onBack}>Verbindung abbrechen</Button>
  </>;
  if (state?.phase === "saving") return <InlineLoading description="Inge speichert die Einrichtung …" />;
  const expired = !login && state?.phase === "start" && !state.invite && !state.connecting;
  const portal = link.startsWith("https://web.halloinge.com/");
  return <>
    {expired ? <>
      <ScreenTitle>Der QR-Code ist abgelaufen</ScreenTitle>
      <Button id="refresh" onClick={retry}>Neuen QR-Code anzeigen</Button>
    </> : !image ? <InlineLoading description="Inge bereitet die Verbindung vor …" /> :
      <SplitDetailLayout visual={<img className={styles.qr} id={login ? "loginQr" : "qr"} src={image} alt="QR-Code zum Verbinden mit Inge" />}>
        <div className={styles.instructions}>
          <ScreenTitle>{login ? "Auf dem Handy anmelden" : "QR-Code scannen"}</ScreenTitle>
          {settings.preview ? <Anchor target="_blank" rel="noopener noreferrer" href={link}>Begleit-App in einem neuen Tab öffnen</Anchor> :
            <p>{portal ? "Öffne die Handykamera oder web.halloinge.com und scanne den Code." :
              settings.base === "local" ? "Verbinde das Handy mit demselben Heimnetz und scanne den Code." : "Scanne den Code mit der Handykamera."}</p>}
          {login ? <><p>Melde dich mit deinem Konto an.</p><p id="addressUrl">{settings.origin}</p></> :
            <><p>Vergleiche danach die Zahlen auf beiden Geräten.</p><strong role="timer">Noch {seconds} Sekunden gültig</strong></>}
          {settings.base === "local" && !settings.preview && <Trust origin={settings.origin} />}
        </div>
      </SplitDetailLayout>}
    {(options || login) && <div className={styles.actions}>
      {options && <Button id="options" kind="secondary" onClick={options}>Fernzugriff ändern</Button>}
      {login && <Button id="closeAddress" onClick={() => {
        sessionStorage.removeItem("inge.remote");
        location.replace("/");
      }}>Inge öffnen</Button>}
    </div>}
  </>;
}
