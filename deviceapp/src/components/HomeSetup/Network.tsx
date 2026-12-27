import { useEffect, useState } from "react";
import { IconWifi, IconRefresh } from "@tabler/icons-react";
import { AppIcon, Button, Callout, Checkbox, InlineLoading, ScreenTitle, TextInput } from "@/components/DeviceUI";
import { connectWifi, loadWifiNetworks } from "@/lib/wifiControl";
import type { WifiNetwork } from "@/lib/wifiNetworks";
import SetupForm from "./SetupForm";
import styles from "./setup.module.scss";

export default function Network({ next }: { next: () => void }) {
  const [networks, setNetworks] = useState<WifiNetwork[]>();
  const [selected, setSelected] = useState<WifiNetwork>();
  const [connected, setConnected] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(0);
  useEffect(() => {
    let closed = false;
    setError("");
    setNetworks(undefined);
    void window.avatarmedikiShell?.wifi?.status?.().then(state => {
      if (!closed) setConnected(state.ssid ? "Verbunden mit " + state.ssid : state.wired ? "Netzwerkkabel verbunden" : "");
    }).catch(() => {});
    void loadWifiNetworks().then(result => {
      if (!closed) setNetworks(result.networks);
    }).catch(() => {
      if (!closed) setNetworks([]);
    });
    return () => { closed = true; };
  }, [scan]);

  if (selected) {
    const open = selected.security === "none" || selected.security === "owe";
    return <>
      <ScreenTitle>{selected.ssid}</ScreenTitle>
      {error && <Callout kind="warning">{error}</Callout>}
      <SetupForm id="wireless" hasFields={!open} busy={busy} submit="Verbinden" onSubmit={({ passphrase }) => {
        setBusy(true);
        void connectWifi({ ssid: selected.ssid, security: selected.security, passphrase: passphrase || "" })
          .then(next).catch(() => {
            setError("Verbindung fehlgeschlagen. Prüfe das WLAN und versuche es erneut.");
            setBusy(false);
          });
      }}>
        {open ? <p>Dieses WLAN braucht kein Passwort.</p> : <>
          <TextInput id="pass" labelText="WLAN-Passwort" name="passphrase" type={show ? "text" : "password"} required />
          <Checkbox labelText="Passwort anzeigen" checked={show} onChange={event => setShow(event.target.checked)} />
        </>}
        <Button kind="secondary" disabled={busy} onClick={() => { setSelected(undefined); setShow(false); setError(""); }}>Anderes WLAN wählen</Button>
      </SetupForm>
    </>;
  }
  return <>
    <ScreenTitle>WLAN auswählen</ScreenTitle>
    {connected && <Button id="wired" onClick={next}>{connected} · Weiter</Button>}
    {!networks ? <InlineLoading description="WLAN wird gesucht …" /> :
      networks.length ? <div id="networks" className={styles.networks}>
        {networks.map(net => <Button kind="secondary" key={net.ssid} icon={<AppIcon icon={IconWifi} />} onClick={() => {
          if (net.active) return next();
          if (!["wpa", "wpa3", "none", "owe"].includes(net.security || "")) {
            return setError("Dieses WLAN benötigt besondere Einstellungen. Bitte wähle ein anderes Netz.");
          }
          setError("");
          setSelected(net);
        }}>{net.ssid} · {net.active ? "Verbunden" : (net.signal ?? 0) >= 65 ? "Stark" : (net.signal ?? 0) >= 35 ? "Mittel" : "Schwach"}</Button>)}
      </div> : <p>Kein WLAN gefunden. Bitte versuche es näher am Router erneut.</p>}
    {error && <Callout kind="warning">{error}</Callout>}
    <Button kind="secondary" icon={<AppIcon icon={IconRefresh} />} onClick={() => setScan(scan + 1)}>Erneut suchen</Button>
  </>;
}
