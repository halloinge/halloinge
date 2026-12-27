import { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { IconArrowRight, IconDeviceTablet, IconQrcode } from "@tabler/icons-react";
import "../tailwind.css";
import "../scss/ui.scss";
import { AppIcon } from "ui/AppIcon";
import { Button, Callout } from "ui/Primitives";
import { Disclosure, DisclosureTrigger, Form, NativeInput } from "ui/Controls";
import { TextInput } from "ui/Fields";
import login from "../components/Login/login.module.scss";
import styles from "./connect.module.scss";
import { deviceLink, inputError, parseTarget, type ConnectTarget } from "./target";
import Camera from "./Camera";

const storageKey = "halloinge.connect.lastDevice";
function rememberedId() {
  try {
    const id = localStorage.getItem(storageKey);
    return id && /^[a-f0-9]{24}$/.test(id) ? id : "";
  } catch { return ""; }
}

function Connect({ initial, invalid }: { initial: ConnectTarget | null; invalid: boolean }) {
  const [target, setTarget] = useState(initial);
  const [recent, setRecent] = useState(rememberedId);
  const [remember, setRemember] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(invalid ? "Der Link ist ungültig. Scanne den Code am Gerät erneut." : "");
  const cancel = useCallback((reason = "") => {
    setScanning(false);
    setError(reason);
  }, []);
  const read = useCallback((text: string) => {
    const next = parseTarget(text);
    cancel(next ? "" : inputError(text));
    setTarget(next);
  }, [cancel]);

  async function openDevice(device: ConnectTarget) {
    if (busy) return;
    setError("");
    setBusy(true);
    const link = deviceLink(device);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      // Only check reachability. The device authenticates on its own origin.
      // No account data, cookies or QR fragment are part of the probe.
      await fetch(new URL("/.well-known/omat-connect", link), {
        credentials: "omit", mode: "no-cors",
        cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal,
      });
      if (remember) {
        try { localStorage.setItem(storageKey, device.id); } catch { /* Optional on private browsers. */ }
      }
      window.location.replace(link);
    } catch {
      setError("Gerät nicht erreichbar. Prüfe, ob es eingeschaltet, mit dem Internet verbunden und der Fernzugriff aktiv ist.");
      setBusy(false);
    } finally { window.clearTimeout(timeout); }
  }

  return <main className={login.page}>
    <div className={login.landscape} />
    <section className={login.sheet}>
      <div className={login.form}>
        <div className={styles.brand}><img className={login.logo} src="/icon-192.png" alt="" />Hallo Inge · Begleit-App</div>
        <h1>{scanning ? "QR-Code scannen" : target?.invite ? "Gerät einrichten" : target ? "Gerät öffnen" : <>Mit <span>Hallo Inge</span><br />verbinden</>}</h1>
        {error && <Callout kind="error" className={styles.error}>{error}</Callout>}
        {scanning ? <div className={login.actions}><Camera read={read} cancel={cancel} /></div> : target ? <>
          <p>{target.invite
            ? "Vergleiche gleich die Zahlen auf beiden Bildschirmen. Bestätige am Gerät, wenn sie übereinstimmen. Danach legst du dein Konto an."
            : "Die Begleit-App öffnet sich auf deinem Gerät. Dort kannst du dich mit deinem Konto anmelden."}</p>
          <div className={login.actions}>
            <strong className={styles.identity}><AppIcon icon={IconDeviceTablet} size={22} /> Gerät · {target.id.slice(-6).toUpperCase()}</strong>
            <label className={styles.remember}>
              <NativeInput type="checkbox" checked={remember} disabled={busy} onChange={e => setRemember(e.target.checked)} />
              Geräteadresse in diesem Browser merken
            </label>
            <Button large disabled={busy} icon={<AppIcon icon={IconArrowRight} />} onClick={() => openDevice(target)}>
              {busy ? "Verbindung wird geprüft …" : target.invite ? "Einrichtung starten" : "Begleit-App öffnen"}
            </Button>
            <Button kind="ghost" disabled={busy} onClick={() => { setTarget(null); setRemember(false); setError(""); }}>Anderes Gerät wählen</Button>
          </div>
        </> : <>
          <p>Scanne den QR-Code auf dem Bildschirm deines Geräts. Du kannst dein Konto danach einrichten.</p>
          <div className={login.actions}>
            {recent && <div className={styles.recent}>
              <Button large disabled={busy} icon={<AppIcon icon={IconArrowRight} />} onClick={() => openDevice({ id: recent })}>
                {busy ? "Verbindung wird geprüft …" : "Gerät " + recent.slice(-6).toUpperCase() + " öffnen"}
              </Button>
              <Button kind="ghost" disabled={busy} onClick={() => {
                try { localStorage.removeItem(storageKey); setRecent(""); setError(""); }
                catch { setError("Bitte lösche die Websitedaten in deinem Browser."); }
              }}>Gespeicherte Adresse entfernen</Button>
            </div>}
            <Button large kind={recent ? "secondary" : "primary"} disabled={busy} onClick={() => { setError(""); setScanning(true); }}
              icon={<AppIcon icon={IconQrcode} size={22} />}>QR-Code scannen</Button>
            <Disclosure className={styles.manual}>
              <DisclosureTrigger>Link oder Geräteadresse eingeben</DisclosureTrigger>
              <Form stacked onSubmit={event => {
                event.preventDefault();
                const form = event.currentTarget;
                read(String(new FormData(form).get("link") || ""));
                form.reset();
              }}>
                <TextInput name="link" labelText="Link oder Geräteadresse" required maxLength={180}
                  autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="….connect.halloinge.com" />
                <Button type="submit" kind="secondary" disabled={busy}>Weiter</Button>
              </Form>
            </Disclosure>
          </div>
          <Disclosure className={styles.help}>
            <DisclosureTrigger>Wo finde ich den QR-Code?</DisclosureTrigger>
            <p>Aktiviere bei der Einrichtung den Fernzugriff mit dem Aufkleber oder Einmalcode. Der QR-Code erscheint dann auf dem Gerät.</p>
            <p>Schon eingerichtet? Wähle beim Start „Handy verbinden“. Im Modus „Nur lokal“ öffnest du die Adresse vom Gerät direkt im Heimnetz.</p>
          </Disclosure>
        </>}
      </div>
    </section>
  </main>;
}

// Remove the invitation before rendering, including invalid links.
function render() {
  const hash = location.hash;
  const initial = hash ? parseTarget("https://web.halloinge.com/" + hash) : null;
  if (hash || location.search) history.replaceState(null, "", "/");
  root.render(<Connect key={++visit} initial={initial} invalid={!!hash && !initial} />);
}
const root = createRoot(document.getElementById("root")!);
let visit = 0;
window.addEventListener("hashchange", render);
render();
