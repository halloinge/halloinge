import React, { useEffect, useRef, useState } from "react";
import {
  Actions,
  Anchor,
  Button,
  Callout,
  Hint,
  LoadError,
  NumberInput,
  Panel,
  Select,
  SelectItem,
} from "ui";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import styles from "./intakeTests.module.scss";

const phases: Record<string, string> = { queued: "Wartet auf das Gerät", recording: "Hintergrund wird aufgenommen",
  processing: "Bilder werden zusammengerechnet", ready: "Hintergrund gespeichert", failed: "Aufnahme fehlgeschlagen", cancelled: "Aufnahme abgebrochen" };
const problems: Record<string, string> = { expired: "Das Gerät hat die Aufnahme nicht rechtzeitig abgeschlossen. Prüfe, ob es eingeschaltet und verbunden ist.",
  camera_unavailable: "Es waren keine Kamerabilder verfügbar. Prüfe die Kamera am Gerät.",
  interrupted: "Die Aufnahme oder Übertragung wurde unterbrochen. Du kannst sie erneut starten.", image_failed: "Die Kamerabilder konnten nicht verarbeitet werden." };
export default function IntakeBackgroundCapture({ patientId }: { patientId: string }) {
  const devices = devicesApi.useSearchDevicesQuery({ patient: patientId });
  const candidates = (devices.data || []).filter((d: any) => d.kind === "avatarmediki");
  const [selectedDevice, setDevice] = useState("");
  const deviceId = selectedDevice || candidates[0]?.id || "";
  const [durationSeconds, setDuration] = useState(150);
  const [targetFrames, setFrames] = useState(30);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const initialized = useRef("");
  const requestId = useRef<string | null>(null);
  const query = appsApi.useGetIntakeBackgroundQuery({ patientId, deviceId }, { skip: !deviceId, pollingInterval: 3000 });
  const entry = query.currentData;
  const active = ["queued", "recording", "processing"].includes(entry?.status);
  const image = appsApi.useGetIntakeBackgroundImageQuery({ patientId, deviceId, backgroundId: entry?.backgroundId }, { skip: !deviceId || !entry?.backgroundId });
  const [start, starting] = appsApi.useStartIntakeBackgroundMutation();
  const [cancel, cancelling] = appsApi.useCancelIntakeBackgroundMutation();
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (!deviceId || query.isFetching || initialized.current === deviceId) return;
    initialized.current = deviceId;
    setDuration(entry?.durationSeconds || 150); setFrames(entry?.targetFrames || 30); requestId.current = null;
  }, [deviceId, entry, query.isFetching]);
  const invalid = !Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 600 ||
    !Number.isInteger(targetFrames) || targetFrames < 1 || targetFrames > 120 || targetFrames > durationSeconds;
  const pending = starting.isLoading || cancelling.isLoading;
  const saved = image.currentData?.background;
  const elapsed = entry?.startedAt ? Math.max(0, Math.floor((now - Date.parse(entry.startedAt)) / 1000)) : 0;
  const begin = async () => {
    setError(""); requestId.current ||= crypto.randomUUID();
    try {
      await start({ patientId, deviceId, requestId: requestId.current, durationSeconds, targetFrames }).unwrap();
      requestId.current = null; await query.refetch();
    } catch { setError("Aufnahme konnte nicht gestartet werden. Prüfe die Verbindung; möglicherweise läuft bereits eine Aufnahme."); }
  };
  return <section className={styles.root} aria-label="Hintergrund aufnehmen">
    <h3>Hintergrund mit Langzeitbelichtung</h3>
    <p>Erzeuge einmal einen ruhigen Hintergrund für die Skelettbilder dieses Geräts.
      Halte die Kamera während der Aufnahme an derselben Position. Die Kamera nimmt nur die eingestellten Einzelbilder auf.</p>
    <div className={styles.controls}>
      <Select id="background-device" labelText="Gerät" value={deviceId} disabled={pending}
        onChange={e => { setDevice(e.target.value); requestId.current = null; setError(""); }}>
        {!candidates.length && <SelectItem value="" text="Kein Gerät zugeordnet" />}
        {candidates.map((d: any) => <SelectItem key={d.id} value={d.id} text={d.meta?.name || d.name || d.deviceId || d.id} />)}
      </Select>
      <NumberInput id="background-duration" labelText="Belichtungsdauer (Sekunden)" value={durationSeconds} min={5} max={600} step={5}
        disabled={active || pending} onChange={(_e, value) => { setDuration(value); requestId.current = null; }} />
      <NumberInput id="background-frames" labelText="Anzahl Frames" value={targetFrames} min={1} max={120} step={1}
        disabled={active || pending} onChange={(_e, value) => { setFrames(value); requestId.current = null; }} />
    </div>
    <Hint>{invalid ? "Bitte 5–600 Sekunden und 1–120 Frames wählen, mit mindestens einer Sekunde Abstand."
      : `${targetFrames} Bilder in ${durationSeconds} Sekunden · ein Bild alle ${(durationSeconds / targetFrames).toLocaleString("de-DE", { maximumFractionDigits: 2 })} Sekunden.`}
      {" "}Die Werte gelten beim Start. Standard: 150 Sekunden, 30 Frames, 5 Sekunden Abstand.</Hint>
    <Actions className={styles.toolbar}>
      <Button type="button" onClick={begin} disabled={!deviceId || devices.isError || query.isError || query.isLoading || invalid || active || pending}>Hintergrund aufnehmen</Button>
      {active && <Button type="button" kind="secondary" disabled={pending} onClick={async () => {
        setError("");
        try { await cancel({ patientId, deviceId, requestId: entry.requestId }).unwrap(); query.refetch(); }
        catch { setError("Abbruch konnte nicht bestätigt werden. Bitte den Status erneut prüfen."); }
      }}>Aufnahme abbrechen</Button>}
    </Actions>
    {(error || devices.isError || query.isError) && <Callout kind="error" title={error || "Gerät oder Aufnahmestatus konnte nicht geladen werden."} />}
    {entry && <Callout kind={entry.problem ? "warning" : "info"}>
      <p><strong>{phases[entry.status] || entry.status}</strong>{active && ` · ${entry.frameCount || 0} / ${entry.targetFrames} Frames`}
        {entry.status === "recording" && ` · noch etwa ${Math.max(0, entry.durationSeconds - elapsed)} Sekunden`}</p>
      {entry.status === "queued" && <p>Das verbundene Gerät startet die Kamera beim nächsten Abgleich.</p>}
      {entry.problem && <p>{problems[entry.problem] || "Bitte die Aufnahme erneut starten."}</p>}
    </Callout>}
    {saved && <Panel as="figure" className={styles.previewCard}>
      <img src={saved.jpeg} alt="Gespeicherter Hintergrund für Skelettbilder" style={{ width: "100%", display: "block" }} />
      <figcaption>
        <p>{saved.frameCount} Bilder · angefordert: {(saved.requestedDurationMs || saved.durationMs) / 1000} Sekunden
          {" · "}{saved.width} × {saved.height} Pixel · JPG</p>
        <p>{new Date(saved.lastFrameAt).toLocaleString("de-DE")}</p>
        {saved.frameCount < (saved.requestedFrameCount || 1) && <p>Es konnten nur {saved.frameCount} von {saved.requestedFrameCount} Bildern verwendet werden.
          {saved.frameCount === 1 && " Das letzte Kamerabild dient als Ersatz."}</p>}
        <Anchor href={saved.jpeg} download="langzeitbelichtung.jpg">Hintergrund als JPG herunterladen</Anchor>
      </figcaption>
    </Panel>}
    {image.isError && <LoadError onReload={() => image.refetch()}>Die gespeicherte Vorschau konnte nicht geladen werden.</LoadError>}
    <Hint>Der gespeicherte Hintergrund wird für neue Skelettaufnahmen und Kameratests dieses Geräts verwendet.
      Eine neue Aufnahme ersetzt ihn erst nach erfolgreichem Speichern. Kameraauswertung und Einnahmeentscheidung bleiben unverändert.</Hint>
  </section>;
}
