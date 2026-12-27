import React, { useEffect, useState } from "react";
import {
  Actions,
  Button,
  Callout,
  Checkbox,
  ConfirmAction,
  Disclosure,
  DisclosureTrigger,
  Empty,
  Hint,
  Panel,
  Select,
  Stack,
  TextInput,
} from "ui";
import { Link } from "react-router-dom";
import { AppIcon } from "ui/AppIcon";
import { IconBattery2, IconCircleDot, IconVolume } from "@tabler/icons-react";
import { sendDeviceCommand, type DeviceCommand } from "components/CompanionSync/deviceCommands";
import styles from "./bluetooth.module.scss";

type Config = {
  motionEnabled: boolean;
  buttonEnabled: boolean;
  sensitivity: string;
  cooldownSeconds: number;
};
type Device = {
  address: string;
  name: string;
  kind?: string;
  paired?: boolean;
  remembered?: boolean;
  connected?: boolean;
  active?: boolean;
  audioCapable?: boolean;
  config?: Config;
  motionAvailable?: boolean;
  message?: string;
  telemetry?: { battery?: number; temperature?: number; light?: number };
  sampledAt?: string;
  lastEvent?: { kind: string; at: string; test: boolean };
  testingUntil?: string;
};
type Props = {
  deviceId: string;
  online: boolean;
  bluetooth?: any;
  audio?: any;
  intakeUrl?: string;
};
type Run = (action: string, device: Device, config?: Config) => Promise<void>;
const nameOf = (d: Device) =>
  d.name && !/^(?:[a-f\d]{2}[:-]){5}[a-f\d]{2}$/i.test(d.name)
    ? d.name
    : d.kind === "puck"
      ? "Puck.js"
      : d.audioCapable
        ? "Lautsprecher ohne Namen"
        : "Unbekanntes Gerät";
const time = (value: string) =>
  new Date(value).toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function PuckSettings({
  device,
  disabled,
  run,
  intakeUrl,
}: {
  device: Device;
  disabled: boolean;
  run: Run;
  intakeUrl?: string;
}) {
  const [draft, setDraft] = useState<Config>(device.config!);
  const [now, setNow] = useState(Date.now());
  const until = Date.parse(device.testingUntil || "") || 0;
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  const testSignal =
    device.lastEvent?.test &&
    Date.parse(device.lastEvent.at) >= until - 60_000 &&
    Date.parse(device.lastEvent.at) <= until;
  const changed = (Object.keys(draft) as (keyof Config)[]).some(
    (key) => draft[key] !== device.config?.[key],
  );
  const valid =
    Number.isInteger(draft.cooldownSeconds) &&
    draft.cooldownSeconds >= 10 &&
    draft.cooldownSeconds <= 600;
  const change = (patch: Partial<Config>) => setDraft({ ...draft, ...patch });
  return (
    <div className={styles.puckSettings}>
      <div className={styles.settingsHeading}>
        <h4>Einnahme auslösen</h4>
        {intakeUrl && <Link to={intakeUrl}>Einnahmezeiten einstellen →</Link>}
      </div>
      <Hint>Startet die Beobachtung, bestätigt keine Einnahme.</Hint>
      {device.connected && device.motionAvailable === false && (
        <Callout>
          Dieser Puck unterstützt nur die Taste. Bewegung benötigt Puck.js v2 oder v2.1.
        </Callout>
      )}
      <fieldset disabled={disabled || !device.connected}>
        <legend className={styles.srOnly}>Auslöser</legend>
        <Checkbox
          labelText="Bewegung"
          checked={draft.motionEnabled}
          disabled={device.motionAvailable === false}
          onChange={(e) => change({ motionEnabled: e.target.checked })}
        />
        <Checkbox
          labelText="Taste"
          checked={draft.buttonEnabled}
          onChange={(e) => change({ buttonEnabled: e.target.checked })}
        />
        {draft.motionEnabled && (
          <Select
            labelText="Empfindlichkeit"
            value={draft.sensitivity}
            onChange={(e) => change({ sensitivity: e.target.value })}
          >
            <option value="low">Niedrig</option>
            <option value="medium">Mittel</option>
            <option value="high">Hoch</option>
          </Select>
        )}
        <Disclosure className={styles.advanced}>
          <DisclosureTrigger>Weitere Einstellungen</DisclosureTrigger>
          <TextInput
            labelText="Signalpause"
            helperText="10–600 Sekunden"
            type="number"
            min={10}
            max={600}
            step={1}
            value={draft.cooldownSeconds}
            invalid={!valid}
            invalidText="Bitte 10–600 Sekunden eingeben."
            onChange={(e) => change({ cooldownSeconds: Number(e.target.value) })}
          />
        </Disclosure>
        {changed && (
          <Actions className={styles.saveRow}>
            <Button
              type="button"
              disabled={disabled || !device.connected || !valid}
              onClick={() => void run("configure", device, draft).catch(() => {})}
            >
              Speichern
            </Button>
            <Button type="button" kind="secondary" onClick={() => setDraft(device.config!)}>
              Verwerfen
            </Button>
          </Actions>
        )}
      </fieldset>
      <section className={styles.testSection} aria-label="Puck testen">
        <Actions className={styles.actions}>
          <Button
            kind="secondary"
            type="button"
            disabled={disabled || !device.connected || remaining > 0 || changed}
            onClick={() => void run("test", device).catch(() => {})}
          >
            {remaining > 0 ? `Test läuft · ${remaining} s` : "60 Sekunden testen"}
          </Button>
          <Button
            kind="secondary"
            type="button"
            disabled={disabled || !device.connected}
            onClick={() => void run("identify", device).catch(() => {})}
          >
            Blinken lassen
          </Button>
        </Actions>
        {changed && <Hint>Änderungen vor dem Test speichern.</Hint>}
        {until > 0 && (
          <Callout kind={testSignal ? "success" : "info"}>
            <strong>
              {testSignal
                ? `${device.lastEvent!.kind === "motion" ? "Bewegung" : "Tastendruck"} erkannt ✓`
                : remaining > 0
                  ? "Puck jetzt bewegen oder Taste drücken."
                  : "Test beendet · Kein Signal erkannt"}
            </strong>
            {remaining > 0 && <span>Testmodus · Keine Einnahme wird gestartet.</span>}
          </Callout>
        )}
        {device.lastEvent && (
          <Hint>
            Letztes Signal: {device.lastEvent.kind === "motion" ? "Bewegung" : "Taste"} ·{" "}
            {time(device.lastEvent.at)}
            {device.lastEvent.test ? " · Test" : ""}
          </Hint>
        )}
      </section>
      <Disclosure className={styles.advanced}>
        <DisclosureTrigger>Sensorwerte & Geräteinfo</DisclosureTrigger>
        {device.telemetry && (
          <dl className={styles.telemetry}>
            <div>
              <dt>Temperatur</dt>
              <dd>
                {device.telemetry.temperature == null
                  ? "–"
                  : `${device.telemetry.temperature.toLocaleString("de-DE", {
                      maximumFractionDigits: 1,
                    })} °C`}
              </dd>
            </div>
            <div>
              <dt>Helligkeit</dt>
              <dd>
                {device.telemetry.light == null
                  ? "–"
                  : `${Math.round(device.telemetry.light * 100)} %`}
              </dd>
            </div>
          </dl>
        )}
        {device.sampledAt && (
          <Hint>Stand: {new Date(device.sampledAt).toLocaleString("de-DE")}</Hint>
        )}
        <Hint>Bluetooth-Adresse: {device.address}</Hint>
        <Hint>Bewegungserkennung benötigt mehr Batterie als die Taste.</Hint>
      </Disclosure>
    </div>
  );
}

export default function BluetoothPanel({ deviceId, online, bluetooth, audio, intakeUrl }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [searched, setSearched] = useState(false);
  const merged = new Map<string, Device>();
  for (const d of audio?.devices || [])
    merged.set(d.address, { ...d, kind: d.audioCapable ? "audio" : "unknown" });
  for (const d of bluetooth?.devices || []) {
    const audioDevice = merged.get(d.address);
    merged.set(
      d.address,
      d.kind === "puck"
        ? { ...d }
        : audioDevice?.audioCapable
          ? { ...d, ...audioDevice, kind: "audio" }
          : { ...audioDevice, ...d },
    );
  }
  const all = [...merged.values()].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "de"));
  const supported = all.filter((d) => d.kind === "audio" || d.kind === "puck" || d.audioCapable);
  const unknown = all.filter((d) => !supported.includes(d));
  const mine = supported.filter(
    (d) => d.remembered || d.paired || d.connected || d.address === audio?.selectedDeviceAddress,
  );
  const available = supported.filter((d) => !mine.includes(d));
  const disabled = !online || pending !== null;
  const command = async (key: string, type: DeviceCommand["type"], payload?: unknown) => {
    setPending(key);
    setError("");
    setMessage("");
    setShowFeedback(false);
    try {
      await sendDeviceCommand({
        deviceId,
        type,
        ...(payload === undefined ? {} : { payload }),
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Bluetooth-Aktion fehlgeschlagen. Bitte erneut versuchen.",
      );
      throw e;
    } finally {
      setPending(null);
    }
  };
  const run: Run = async (action, device, config) => {
    if (device.kind === "puck")
      await command(`${action}-${device.address}`, "bluetooth.manage", {
        action,
        address: device.address,
        ...(config ? { config } : {}),
      });
    else
      await command(
        `${action}-${device.address}`,
        action === "disconnect" ? "audio.output.disconnect" : "audio.output.select",
        action === "disconnect" ? { address: device.address } : { target: device.address },
      );
    setMessage(
      action === "test"
        ? "Test gestartet."
        : action === "identify"
          ? "Blinksignal gesendet."
          : action === "forget"
            ? "Puck entfernt."
            : action === "configure"
              ? "Einstellungen gespeichert."
              : `${nameOf(device)}: ${action === "disconnect" ? "getrennt" : "verbunden"}.`,
    );
    setShowFeedback(["configure", "identify", "forget"].includes(action));
  };
  const row = (d: Device) => (
    <Panel as="article" className={styles.device} key={d.address} aria-label={nameOf(d)}>
      <div className={styles.row}>
        <span className={styles.deviceIcon} aria-hidden="true">
          <AppIcon icon={d.kind === "puck" ? IconCircleDot : IconVolume} />
        </span>
        <div className={styles.deviceCopy}>
          <strong>{nameOf(d)}</strong>
          <span className={online && d.connected ? styles.connected : styles.disconnected}>
            {!online
              ? "Hallo Inge offline"
              : d.connected
                ? d.active
                  ? "Aktive Tonausgabe"
                  : "Verbunden"
                : "Nicht verbunden"}
          </span>
        </div>
        {online && d.connected && d.telemetry?.battery != null && (
          <span
            className={styles.battery}
            aria-label={`Batterie ${Math.round(d.telemetry.battery)} Prozent`}
          >
            <AppIcon icon={IconBattery2} /> {Math.round(d.telemetry.battery)} %
          </span>
        )}
        {!d.connected && (
          <Button
            kind="secondary"
            disabled={disabled || (d.kind === "puck" && !bluetooth?.available)}
            onClick={() => void run("connect", d).catch(() => {})}
          >
            {pending === `connect-${d.address}` ? "Verbindet…" : "Verbinden"}
          </Button>
        )}
      </div>
      {online && d.message && <Callout>{d.message}</Callout>}
      {(d.remembered || d.paired || d.connected) && (
        <Disclosure className={styles.details}>
          <DisclosureTrigger aria-label={`${nameOf(d)}: Einstellungen`}>
            Einstellungen
          </DisclosureTrigger>
          <div className={styles.detailContent}>
            {d.kind === "puck" && d.config && (
              <PuckSettings
                key={JSON.stringify(d.config)}
                device={d}
                disabled={disabled}
                run={run}
                intakeUrl={intakeUrl}
              />
            )}
            {d.kind !== "puck" && <Hint>Bluetooth-Adresse: {d.address}</Hint>}
            <Actions className={styles.deviceActions}>
              {d.connected && (
                <Button
                  kind="secondary"
                  disabled={disabled}
                  onClick={() => void run("disconnect", d).catch(() => {})}
                >
                  {pending === `disconnect-${d.address}` ? "Trennt…" : "Trennen"}
                </Button>
              )}
              {d.kind !== "puck" && d.connected && !d.active && (
                <Button
                  kind="secondary"
                  disabled={disabled}
                  onClick={() => void run("connect", d).catch(() => {})}
                >
                  Als Tonausgabe verwenden
                </Button>
              )}
              {d.kind === "puck" && d.remembered && (
                <ConfirmAction
                  kind="danger--secondary"
                  disabled={disabled}
                  heading="Puck und Einstellungen entfernen? Die Zuordnung unter Einnahmeerkennung muss danach angepasst werden."
                  confirmLabel="Puck entfernen"
                  onConfirm={() => void run("forget", d).catch(() => {})}
                >
                  Gerät entfernen
                </ConfirmAction>
              )}
            </Actions>
          </div>
        </Disclosure>
      )}
    </Panel>
  );
  return (
    <Panel
      as="section"
      className={styles.panel}
      aria-label="Bluetooth-Geräte"
      aria-busy={pending === "scan"}
    >
      <header className={styles.header}>
        <h3>Meine Geräte</h3>
        <Button
          disabled={disabled || (!bluetooth?.available && !audio?.available)}
          onClick={() =>
            void command("scan", bluetooth?.available ? "bluetooth.scan" : "audio.output.scan")
              .then(() => {
                setSearched(true);
                setMessage("Suche abgeschlossen.");
              })
              .catch(() => {})
          }
        >
          {pending === "scan" ? "Sucht…" : "Geräte suchen"}
        </Button>
      </header>
      {!online && <Callout>Hallo Inge ist offline. Zum Verbinden muss das Gerät online sein.</Callout>}
      {online && bluetooth?.available === false && (
        <Callout>{bluetooth.message || "Bluetooth ist auf diesem Gerät nicht verfügbar."}</Callout>
      )}
      {error && <Callout kind="error">{error}</Callout>}
      {showFeedback && message ? (
        <Callout>{message}</Callout>
      ) : (
        <p role="status" className={styles.srOnly}>
          {message}
        </p>
      )}
      <Stack>
        {mine.length ? mine.map(row) : <Empty compact>Noch keine Geräte verbunden.</Empty>}
      </Stack>
      <section className={styles.nearby} aria-label="Geräte in der Nähe">
        <h3>In der Nähe</h3>
        {available.length ? (
          <Stack>{available.map(row)}</Stack>
        ) : (
          <Hint>
            {pending === "scan"
              ? "Zubehör wird gesucht…"
              : searched
                ? "Kein neues Zubehör gefunden. Erneut suchen?"
                : "Zubehör einschalten und „Geräte suchen“ wählen."}
          </Hint>
        )}
      </section>
      <Disclosure className={styles.help}>
        <DisclosureTrigger>Gerät nicht gefunden?</DisclosureTrigger>
        <p>
          Zubehör neben das Gerät legen und erneut suchen. Einen Puck zuerst von anderen Apps
          trennen.
        </p>
        {unknown.length > 0 && (
          <Disclosure className={styles.advanced}>
            <DisclosureTrigger>Andere Geräte ({unknown.length})</DisclosureTrigger>
            <Hint>Diese Geräte werden noch nicht unterstützt.</Hint>
            {unknown.map((d) => (
              <div className={styles.unknown} key={d.address}>
                <span>{nameOf(d)}</span>
                <small>{d.address}</small>
              </div>
            ))}
          </Disclosure>
        )}
      </Disclosure>
    </Panel>
  );
}
