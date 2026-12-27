import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useEffect, useState } from "react";
import {
  Actions,
  Button,
  Callout,
  InlineLoading,
  Panel,
  Select,
  SelectItem,
  Tag,
  TextInput,
} from "ui";
import { useSelector } from "react-redux";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import {
  sendDeviceCommand,
  type DeviceCommand,
} from "components/CompanionSync/deviceCommands";
import styles from "./gaitSettings.module.scss";

type Props = { patient: { id: string } };
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const numeric = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value: unknown) =>
  typeof value === "string" ? value.slice(0, 500) : "";
const format = (value: unknown, decimals = 1) =>
  numeric(value)?.toLocaleString("de-DE", {
    maximumFractionDigits: decimals,
  }) ?? "Nicht messbar";
const phases: Record<string, string> = {
  preparation: "Vorbereitung",
  starting: "Kamera startet",
  ready: "Kameraprüfung",
  recording: "Messung läuft",
  complete: "Messung beendet",
  error: "Unterbrochen",
};
export default function GaitSettings({ patient }: Props) {
  const deviceQuery = devicesApi.useSearchDevicesQuery({
    patient: patient.id,
  });
  const devices = deviceQuery.currentData || [];
  const available = devices.filter(
    (d: { kind?: string }) => d.kind === "avatarmediki",
  );
  const [selectedId, setSelectedId] = useState("");
  const deviceId: string | undefined =
    available.find((d: { id: string }) => d.id === selectedId)?.id ||
    available[0]?.id;
  const live = useSelector(
    (state: { deviceLive?: Record<string, LiveDeviceState> }) =>
      deviceId ? state.deviceLive?.[deviceId] : undefined,
  );
  const gait = record(live?.state?.gait);
  const result = record(gait?.result);
  const speed = record(result?.speed);
  const [duration, setDuration] = useState("45");
  const [view, setView] = useState("side");
  const [distance, setDistance] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const fresh =
    live?.online === true && now - Date.parse(live.changedAt) < 10000;
  const phase = text(gait?.phase);
  const busy = ["starting", "ready", "recording"].includes(phase);
  const durationNumber = Number(duration);
  const distanceNumber = distance.trim() === "" ? null : Number(distance);
  const valid =
    distanceNumber === null ||
    (Number.isFinite(distanceNumber) &&
      distanceNumber >= 1 &&
      distanceNumber <= 10);
  const command = async (type: DeviceCommand["type"]) => {
    if (!deviceId || pending) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type,
        ...(type === "gait.prepare"
          ? {
              payload: {
                durationSeconds: durationNumber,
                view,
                distanceMeters: distanceNumber,
              },
            }
          : {}),
      });
      setMessage("Das Gerät hat den Befehl bestätigt.");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Befehl fehlgeschlagen.",
      );
    } finally {
      setPending(false);
    }
  };
  const download = () => {
    if (!result) return;
    const exported = {
      exportedAt: new Date().toISOString(),
      deviceId,
      result: {
        version: text(result.version),
        id: text(result.id),
        recordedAt: text(result.recordedAt),
        status: text(result.status),
        settings: {
          view: text(record(result.settings)?.view),
          durationSeconds: numeric(record(result.settings)?.durationSeconds),
          distanceMeters: numeric(record(result.settings)?.distanceMeters),
        },
        cadence: numeric(result.cadence),
        observedSteps: numeric(result.observedSteps),
        stepIntervalSeconds: numeric(result.stepIntervalSeconds),
        intervalVariationPercent: numeric(result.intervalVariationPercent),
        durationSeconds: numeric(result.durationSeconds),
        analyzedSeconds: numeric(result.analyzedSeconds),
        usablePercent: numeric(result.usablePercent),
        effectiveFps: numeric(result.effectiveFps),
        longestGapMs: numeric(result.longestGapMs),
        speed: speed
          ? {
              method: text(speed.method),
              metersPerSecond: numeric(speed.metersPerSecond),
              distanceMeters: numeric(speed.distanceMeters),
              seconds: numeric(speed.seconds),
            }
          : null,
        intervals: Array.isArray(result.intervals)
          ? result.intervals.filter((v) => numeric(v) !== null).slice(0, 400)
          : [],
        reasons: Array.isArray(result.reasons)
          ? result.reasons.map(text).slice(0, 20)
          : [],
      },
      note: "Experimentelle Videoauswertung, nicht klinisch validiert. Manuell gestoppte Geschwindigkeit enthält Reaktions- und gegebenenfalls Netzwerkverzögerungen.",
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(exported, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `ganganalyse-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <AppSettingsPanel title="Ganganalyse">
      <Panel className={styles.panel} aria-label="Ganganalyse fernsteuern">
        <p>
          Geführte Messung auf dem Gerät. Körper und Füße müssen
          vollständig im mittleren Bildbereich sichtbar sein. Die Auswertung ist
          experimentell und noch nicht klinisch validiert.
        </p>
        {!deviceId ? (
          <DeviceAvailability query={deviceQuery} />
        ) : (
          <>
            {available.length > 1 && (
              <Select
                id="gait-device"
                labelText="Hallo Inge"
                value={deviceId}
                disabled={pending}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {available.map(
                  (d: { id: string; meta?: { name?: string } }) => (
                    <SelectItem
                      key={d.id}
                      value={d.id}
                      text={d.meta?.name || d.id}
                    />
                  ),
                )}
              </Select>
            )}
            <p>
              <Tag type={live?.online ? "success" : "gray"}>{live?.online ? "Verbunden" : "Offline"}</Tag> ·{" "}
              {phases[phase] || "Ganganalyse nicht geöffnet"}
              {busy && !fresh ? " · Status nicht aktuell" : ""}
            </p>
            <div className={styles.fields}>
              <Select
                id="gait-duration"
                labelText="Maximale Aufnahmezeit"
                value={duration}
                disabled={busy || pending}
                onChange={(event) => setDuration(event.target.value)}
              >
                {[20, 30, 45, 60, 90, 120].map((n) => (
                  <SelectItem
                    key={n}
                    value={String(n)}
                    text={`${n} Sekunden`}
                  />
                ))}
              </Select>
              <Select
                id="gait-view"
                labelText="Kameraansicht"
                value={view}
                disabled={busy || pending}
                onChange={(event) => setView(event.target.value)}
              >
                <SelectItem value="side" text="Seitlich – bevorzugt" />
                <SelectItem value="front" text="Von vorne – eingeschränkt" />
              </Select>
              <TextInput
                id="gait-distance"
                type="number"
                min={1}
                max={10}
                step={0.1}
                labelText="Vermessene Strecke in Metern (optional)"
                value={distance}
                disabled={busy || pending}
                onChange={(event) => setDistance(event.target.value)}
                invalid={!valid}
                invalidText="1 bis 10 Meter eingeben oder leer lassen."
              />
            </div>
            <p>
              Weitwinkel: Kamera fest aufstellen, Bildränder meiden. Ohne
              geometrische und optische Kalibrierung werden keine Schrittlängen,
              Spurbreiten oder 3D-Winkel ausgegeben.
            </p>
            <Actions className={styles.actions}>
              <Button
                disabled={!live?.online || pending || busy}
                onClick={() => void command("gait.open")}
              >
                Am Gerät öffnen
              </Button>
              <Button
                disabled={!live?.online || pending || !gait || busy || !valid}
                onClick={() => void command("gait.prepare")}
              >
                Kamera vorbereiten
              </Button>
              <Button
                disabled={
                  !fresh || pending || phase !== "ready" || gait?.ready !== true
                }
                onClick={() => void command("gait.start")}
              >
                Messung starten
              </Button>
              <Button
                disabled={!live?.online || pending || phase !== "recording"}
                onClick={() => void command("gait.stop")}
              >
                Beenden und auswerten
              </Button>
              <Button
                kind="secondary"
                disabled={!live?.online || pending || !busy}
                onClick={() => void command("gait.cancel")}
              >
                Abbrechen
              </Button>
            </Actions>
            {pending && (
              <InlineLoading description="Warte auf Bestätigung des Geräts …" />
            )}
            <Callout kind={error ? "error" : "info"}>{error || message || text(gait?.feedback)}</Callout>
            {gait && (
              <p>
                {text(gait.feedback)}{" "}
                {phase === "recording"
                  ? `${format(gait.elapsedSeconds, 0)} Sekunden`
                  : ""}
              </p>
            )}
            {record(gait?.settings)?.distanceMeters != null &&
              phase === "recording" && (
                <div>
                  <p>
                    Die Begleitperson markiert den Übertritt von Start- und
                    Ziellinie. Das ergibt eine manuelle Streckenzeit;
                    Reaktionszeit und Netzwerkverzögerungen beeinflussen den
                    Wert. Keine automatische Geschwindigkeitsmessung.
                  </p>
                  <Button
                    disabled={!fresh || pending || gait?.markerPhase === "done"}
                    onClick={() => void command("gait.marker")}
                  >
                    {gait?.markerPhase === "timing"
                      ? "Ziellinie erreicht"
                      : gait?.markerPhase === "done"
                        ? "Streckenzeit erfasst"
                        : "Startlinie passiert"}
                  </Button>
                </div>
              )}
            {result && (
              <div className={styles.results}>
                <h3>
                  {result.status === "estimated"
                    ? "Geschätzte Messwerte"
                    : "Keine zuverlässige automatische Auswertung"}
                </h3>
                <p>
                  Aufnahme:{" "}
                  {text(result.recordedAt)
                    ? new Date(text(result.recordedAt)).toLocaleString("de-DE")
                    : "–"}{" "}
                  ·{" "}
                  {text(record(result.settings)?.view) === "side"
                    ? "Seitliche Ansicht"
                    : "Frontansicht"}
                </p>
                <dl>
                  <dt>Schrittfrequenz</dt>
                  <dd>
                    {numeric(result.cadence) === null
                      ? "Nicht messbar"
                      : `${format(result.cadence)} Schritte/min`}
                  </dd>
                  <dt>
                    Ausgewertete Schritte (keine vollständige Schrittzählung)
                  </dt>
                  <dd>{format(result.observedSteps, 0)}</dd>
                  <dt>Mittleres Schrittintervall</dt>
                  <dd>
                    {numeric(result.stepIntervalSeconds) === null
                      ? "Nicht messbar"
                      : `${format(result.stepIntervalSeconds, 3)} s`}
                  </dd>
                  <dt>Schwankung der Intervalle (ab 20 Intervallen)</dt>
                  <dd>
                    {numeric(result.intervalVariationPercent) === null
                      ? "Zu wenige gültige Intervalle"
                      : `${format(result.intervalVariationPercent)} %`}
                  </dd>
                  <dt>Auswertbarer Anteil / effektive Bildrate</dt>
                  <dd>
                    {format(result.usablePercent)} % /{" "}
                    {format(result.effectiveFps)} Bilder/s
                  </dd>
                  {speed && (
                    <>
                      <dt>Tempo aus manuell gestoppter Strecke</dt>
                      <dd>
                        {format(speed.metersPerSecond, 2)} m/s (
                        {format(speed.distanceMeters)} m in{" "}
                        {format(speed.seconds, 2)} s)
                      </dd>
                    </>
                  )}
                </dl>
                <p>
                  {Array.isArray(result.reasons)
                    ? result.reasons.map(text).join(" ")
                    : ""}
                </p>
                <Button kind="secondary" onClick={download}>
                  Messbericht herunterladen
                </Button>
                <p>
                  Der Bericht enthält Messwerte und Qualitätsangaben, kein
                  Video. Vor dem Verlassen oder einer neuen Aufnahme
                  herunterladen; Ergebnisse werden nicht dauerhaft in der
                  Patientenakte gespeichert.
                </p>
              </div>
            )}
          </>
        )}
      </Panel>
    </AppSettingsPanel>
  );
}
