import React, { useEffect, useId, useRef, useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Disclosure,
  DisclosureTrigger,
  Empty,
  Form,
  Hint,
  InlineLoading,
  Panel,
  Select,
  SelectItem,
  Tag,
  TextInput,
} from "ui";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import styles from "./remoteWifi.module.scss";

type Mode = "wifi-preferred" | "wifi-only" | "sim-only";
const modeLabels = {
  "wifi-preferred": "WLAN bevorzugt",
  "wifi-only": "Nur WLAN",
  "sim-only": "Nur SIM",
};

type Network = {
  ssid: string;
  security: string;
  signal: number;
  active: boolean;
};

export default function RemoteWifi({
  deviceId,
  online,
  state,
  connectedSsid,
}: {
  deviceId: string;
  online: boolean;
  state: unknown;
  connectedSsid?: string | null;
}) {
  const id = useId();
  const wifi = state as
    | {
        available?: boolean;
        networks?: Network[];
        mode?: Mode;
        modeAvailable?: boolean;
      }
    | undefined;
  const networks = (
    Array.isArray(wifi?.networks) ? wifi.networks.filter((n) => typeof n?.ssid === "string") : []
  )
    .slice()
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || b.signal - a.signal || a.ssid.localeCompare(b.ssid),
    );
  const [ssid, setSsid] = useState("");
  const [security, setSecurity] = useState("wpa");
  const [passphrase, setPassphrase] = useState("");
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedMode, setSelectedMode] = useState<Mode>("wifi-preferred");
  const [confirmed, setConfirmed] = useState(false);
  const commandPending = useRef(false);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [lastScan, setLastScan] = useState<Date | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [manual, setManual] = useState(false);
  const [messageKind, setMessageKind] = useState<"info" | "error" | "success">("info");
  const simOnly = wifi?.mode === "sim-only";
  const supported = wifi?.available === true;
  const secured = security === "wpa" || security === "wpa3";

  useEffect(() => {
    if (message) feedbackRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [message]);

  useEffect(() => {
    if (wifi?.mode) setSelectedMode(wifi.mode);
    setConfirmed(false);
  }, [wifi?.mode]);

  useEffect(() => {
    if (!online || !supported || simOnly || (wifi?.modeAvailable && !wifi.mode)) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState === "hidden" || commandPending.current) return;
      commandPending.current = true;
      setScanning(true);
      setScanMessage("");
      try {
        await sendDeviceCommand({ deviceId, type: "wifi.scan" });
        if (active) setLastScan(new Date());
      } catch (error) {
        if (active)
          setScanMessage(
            error instanceof Error
              ? error.message
              : "WLAN-Suche fehlgeschlagen. Bitte erneut suchen.",
          );
      } finally {
        commandPending.current = false;
        setScanning(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [deviceId, online, supported, simOnly, wifi?.mode, wifi?.modeAvailable, refreshVersion]);

  async function changeMode() {
    if (
      commandPending.current ||
      !online ||
      !wifi?.modeAvailable ||
      !wifi.mode ||
      (selectedMode === "wifi-only" && !confirmed)
    )
      return;
    commandPending.current = true;
    setBusy(true);
    setMessageKind("info");
    setMessage(
      "Verbindungsmodus wird geändert und geprüft. Eine kurze Unterbrechung ist möglich. Bitte bis zu drei Minuten warten.",
    );
    try {
      await sendDeviceCommand({
        deviceId,
        type: "wifi.mode",
        payload: { mode: selectedMode },
      });
      setMessage(`Verbindungsmodus übernommen: ${modeLabels[selectedMode]}.`);
      setConfirmed(false);
      setMessageKind("success");
    } catch (error) {
      setMessageKind("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Der Verbindungsmodus konnte nicht geändert werden.",
      );
    } finally {
      commandPending.current = false;
      setBusy(false);
      setRefreshVersion((value) => value + 1);
    }
  }

  async function run(connect: boolean) {
    if (commandPending.current || !online || !supported || simOnly) return;
    if (connect) {
      const ssidBytes = new TextEncoder().encode(ssid).length;
      const passwordBytes = new TextEncoder().encode(passphrase).length;
      if (!ssid.trim() || ssidBytes > 32 || ssid.includes("\0")) {
        setMessageKind("error");
        setMessage("Bitte gib einen gültigen WLAN-Namen mit höchstens 32 Bytes ein.");
        return;
      }
      if (
        passphrase.includes("\0") ||
        (security === "wpa" &&
          !/^[a-fA-F0-9]{64}$/.test(passphrase) &&
          (passwordBytes < 8 || passwordBytes > 63)) ||
        (security === "wpa3" && (passwordBytes < 1 || passwordBytes > 63))
      ) {
        setMessageKind("error");
        setMessage(
          "Bitte prüfe das WLAN-Passwort. WPA/WPA2 benötigt 8 bis 63 Bytes oder einen Schlüssel mit 64 Hex-Zeichen.",
        );
        return;
      }
    }
    commandPending.current = true;
    setBusy(true);
    setMessageKind("info");
    setMessage(
      connect
        ? "Das Gerät verbindet sich und prüft das neue WLAN. Eine kurze Unterbrechung ist normal. Bitte bis zu drei Minuten warten."
        : "WLAN-Netze am Gerät werden gesucht…",
    );
    const payload = connect
      ? { ssid, security, passphrase: secured ? passphrase : "", hidden }
      : undefined;
    if (connect) setPassphrase("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: connect ? "wifi.connect" : "wifi.scan",
        payload,
      });
      setMessageKind("success");
      if (!connect) setLastScan(new Date());
      setMessage(
        connect
          ? "Das neue WLAN ist verbunden und die Device-App darüber erreichbar. Die bisherige Verbindung bleibt gespeichert."
          : "WLAN-Suche abgeschlossen. Wähle ein Netzwerk oder gib seinen Namen ein.",
      );
    } catch (error) {
      setMessageKind("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Die WLAN-Aktion ist fehlgeschlagen. Bitte erneut versuchen.",
      );
    } finally {
      commandPending.current = false;
      setBusy(false);
      if (connect) setRefreshVersion((value) => value + 1);
    }
  }

  return (
    <Panel as="section" className={styles.panel} aria-labelledby={`${id}-title`}>
      <div className={styles.heading}>
        <div>
          <h3 id={`${id}-title`}>WLAN & Internet</h3>
          <p>Netzwerk auswählen und das Gerät aus der Ferne verbinden.</p>
        </div>
        <Tag type={online ? "success" : "gray"}>{online ? "Live verbunden" : "Gerät offline"}</Tag>
      </div>
      <Callout icon={false} className={styles.connection}>
        <span>{online ? "Aktuelle WLAN-Verbindung" : "Zuletzt gemeldetes WLAN"}</span>
        <strong>
          {simOnly
            ? "WLAN ausgeschaltet"
            : connectedSsid ||
              networks.find((network) => network.active)?.ssid ||
              "Kein verbundenes WLAN gemeldet"}
        </strong>
        <small>
          {wifi?.mode ? modeLabels[wifi.mode] : "Verbindungsmodus noch nicht gemeldet"} · Änderungen
          werden automatisch angezeigt.
        </small>
      </Callout>
      {message && (
        <div ref={feedbackRef}>
          {busy ? (
            <InlineLoading
              description={
                <>
                  {message}
                  {!online && " Verbindung unterbrochen – auf Rückmeldung des Geräts warten…"}
                </>
              }
            />
          ) : (
            <Callout kind={messageKind}>{message}</Callout>
          )}
        </div>
      )}
      {!online ? (
        <p>
          Das Gerät ist offline. Sobald es wieder verbunden ist, kannst du ein neues WLAN
          einrichten.
        </p>
      ) : !supported ? (
        <p>
          Für diese Funktion benötigt das Gerät ein Update der Linux-Gerätesoftware und der
          Device-App.
        </p>
      ) : null}
      {simOnly && (
        <p>
          WLAN ist im Modus „Nur SIM“ ausgeschaltet. Wähle zuerst „WLAN bevorzugt“, um WLAN-Netze zu
          suchen und einzurichten.
        </p>
      )}
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          void run(true);
        }}
      >
        <fieldset className={styles.fields} disabled={busy || !online || !supported || simOnly}>
          <legend>WLAN auswählen</legend>
          <Button
            type="button"
            kind="secondary"
            disabled={scanning}
            onClick={() => void run(false)}
          >
            {scanning ? "WLAN-Netze werden gesucht…" : "WLAN-Netze suchen"}
          </Button>
          <Hint role="status">
            {scanMessage ||
              (lastScan
                ? `Zuletzt gesucht um ${lastScan.toLocaleTimeString("de-DE", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}. `
                : "")}
            {online && supported && !simOnly && "Automatische Suche alle 30 Sekunden."}
          </Hint>
          <div>
            <h4>Verfügbare WLANs am Gerät</h4>
            {!networks.length && scanning ? (
              <InlineLoading description="Netzwerke werden gesucht…" />
            ) : !networks.length ? (
              <Empty compact>
                {simOnly
                  ? "WLAN ist ausgeschaltet."
                  : "Noch keine WLANs gefunden. Suche erneut oder gib den WLAN-Namen unten ein."}
              </Empty>
            ) : (
              <ul className={styles.networks}>
                {networks.map((network) => (
                  <li key={`${network.ssid}-${network.security}`}>
                    <Button
                      type="button"
                      kind={
                        ssid === network.ssid && security === network.security
                          ? "tertiary"
                          : "secondary"
                      }
                      aria-pressed={ssid === network.ssid && security === network.security}
                      disabled={!["wpa", "wpa3", "none", "owe"].includes(network.security)}
                      onClick={() => {
                        setSsid(network.ssid);
                        setSecurity(network.security);
                        setHidden(false);
                        setPassphrase("");
                        setManual(false);
                        setShowPassword(false);
                      }}
                    >
                      {network.ssid}
                      {network.active ? " · verbunden" : ""}
                    </Button>
                    <span>
                      Signal: {network.signal} % ·{" "}
                      {network.security === "none" ? "Offen" : network.security.toUpperCase()}
                      {!["wpa", "wpa3", "none", "owe"].includes(network.security)
                        ? " · vor Ort einrichten"
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Button
            type="button"
            kind="tertiary"
            onClick={() => {
              setManual(!manual);
              setSsid("");
              setPassphrase("");
              setSecurity("wpa");
              setHidden(false);
            }}
          >
            Anderes oder verborgenes WLAN
          </Button>
          {(ssid || manual) && (
            <div className={styles.setup}>
              <h4>{manual ? "WLAN manuell einrichten" : `Mit „${ssid}“ verbinden`}</h4>
              {manual && (
                <>
                  <TextInput
                    id={`${id}-ssid`}
                    labelText="WLAN-Name (SSID)"
                    required
                    value={ssid}
                    onChange={(event) => setSsid(event.target.value)}
                    autoComplete="off"
                  />
                  <Select
                    id={`${id}-security`}
                    labelText="Verschlüsselung"
                    value={security}
                    onChange={(event) => {
                      setSecurity(event.target.value);
                      setPassphrase("");
                    }}
                  >
                    <SelectItem value="wpa" text="WPA / WPA2 Personal" />
                    <SelectItem value="wpa3" text="WPA3 Personal" />
                    <SelectItem value="none" text="Offenes WLAN" />
                    <SelectItem value="owe" text="Enhanced Open (OWE)" />
                  </Select>
                </>
              )}
              {secured && (
                <TextInput
                  id={`${id}-password`}
                  labelText="WLAN-Passwort"
                  type={showPassword ? "text" : "password"}
                  required
                  value={passphrase}
                  autoComplete="new-password"
                  onChange={(event) => setPassphrase(event.target.value)}
                />
              )}
              {secured && (
                <Checkbox
                  id={`${id}-show-password`}
                  labelText="Passwort anzeigen"
                  checked={showPassword}
                  onChange={(_event, checked) => setShowPassword(checked)}
                />
              )}
              {manual && (
                <Checkbox
                  id={`${id}-hidden`}
                  labelText="Verborgenes WLAN"
                  checked={hidden}
                  onChange={(_event, data) => setHidden(data)}
                />
              )}
              <Button type="submit" disabled={scanning || !ssid.trim() || (secured && !passphrase)}>
                Mit diesem WLAN verbinden
              </Button>
            </div>
          )}
        </fieldset>
      </Form>
      <Disclosure className={styles.mode}>
        <DisclosureTrigger>Verbindungsmodus & SIM-Ersatz</DisclosureTrigger>{" "}
        <fieldset
          className={styles.fields}
          disabled={busy || scanning || !online || !wifi?.modeAvailable || !wifi?.mode}
        >
          <legend>Verbindungsmodus</legend>
          <p>
            Aktuell: <strong>{wifi?.mode ? modeLabels[wifi.mode] : "Noch nicht gemeldet"}</strong>
          </p>
          <Select
            id={`${id}-mode`}
            labelText="Verbindung verwenden"
            value={selectedMode}
            onChange={(event) => {
              setSelectedMode(event.target.value as Mode);
              setConfirmed(false);
            }}
          >
            <SelectItem value="wifi-preferred" text="WLAN bevorzugt · SIM als Ersatz" />
            <SelectItem value="wifi-only" text="Nur WLAN · SIM ausgeschaltet" />
            <SelectItem value="sim-only" text="Nur SIM · WLAN ausgeschaltet" />
          </Select>
          {selectedMode === "wifi-only" && (
            <Callout role="alert" kind="warning" title="Achtung: Kein SIM-Ersatz">
              <p>
                Wenn das WLAN ausfällt, kann das Gerät offline sein. Du kannst es dann nicht mehr
                aus der Ferne umstellen und musst es möglicherweise vor Ort wieder verbinden.
              </p>
              <Checkbox
                id={`${id}-confirm`}
                labelText="Ich möchte den SIM-Ersatz ausschalten."
                checked={confirmed}
                onChange={(_event, checked) => setConfirmed(checked)}
              />
            </Callout>
          )}
          {selectedMode === "sim-only" && (
            <p>
              WLAN wird ausgeschaltet. Die Internetverbindung nutzt das Datenvolumen der SIM.
              WLAN-Netze lassen sich wieder suchen, sobald du diesen Modus verlässt.
            </p>
          )}
          {selectedMode === "wifi-preferred" && (
            <p>WLAN wird bevorzugt. Eine eingerichtete SIM bleibt als Ersatz verfügbar.</p>
          )}
          <Button
            type="button"
            onClick={() => void changeMode()}
            disabled={selectedMode === wifi?.mode || (selectedMode === "wifi-only" && !confirmed)}
          >
            Verbindungsmodus übernehmen
          </Button>
        </fieldset>
        {online && !wifi?.modeAvailable && (
          <p>Für die Verbindungsmodi benötigt das Gerät ein Update.</p>
        )}
      </Disclosure>
      <Hint>
        Bei einem fehlgeschlagenen WLAN-Wechsel stellt das Gerät die vorherige Verbindung wieder
        her. WLAN mit Anmeldeseite oder Firmenzugang bitte direkt am Gerät einrichten.
      </Hint>
    </Panel>
  );
}
