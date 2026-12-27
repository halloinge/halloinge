import IntakeReport from "./IntakeReport";
import {
  Actions,
  Callout,
  Button,
  Empty,
  InlineLoading,
  Panel,
  Select,
  SelectItem,
  Tag,
} from "ui";
import React, { useEffect, useRef, useState } from "react";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import styles from "./intakeTests.module.scss";

const phases: Record<string, string> = {
  waiting: "Alarm aktiv · 30-Sekunden-Puffer läuft",
  recording: "Becherentnahme empfangen · Aufnahme läuft",
  queued: "Aufnahme fertig · wartet auf Auswertung",
  analyzing: "YOLO-/KI-Auswertung läuft",
  question: "Rückfrage mit Beantworten-Button angezeigt",
  chat: "Sprachfeedback läuft",
  done: "Test abgeschlossen",
};
const problems: Record<string, string> = {
  no_cup: "Keine Becherentnahme – Rückfrage ausgelöst",
  camera_unavailable: "Keine Kamerabilder verfügbar",
  person_not_detected: "Keine Person erkannt – Kameraauswertung nicht möglich",
  analysis_failed: "Auswertung fehlgeschlagen",
  interrupted: "Aufnahme unterbrochen oder Gerät zu spät gestartet",
};
export default function IntakeTestControls({
  patientId,
}: {
  patientId: string;
}) {
  const devices = devicesApi.useSearchDevicesQuery({ patient: patientId });
  const candidates = (devices.data || []).filter(
    (device: any) => device.kind === "avatarmediki"
  );
  const [selectedDevice, setSelectedDevice] = useState("");
  const deviceId = selectedDevice || candidates[0]?.id || "";
  const [delaySeconds, setDelaySeconds] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now());
  const requestId = useRef<string | null>(null);
  const [create, creation] = appsApi.useCreateMedicationIntakeTestMutation();
  const [control, controlState] =
    appsApi.useControlMedicationIntakeTestMutation();
  const history = appsApi.useGetMedicationIntakesQuery(
    { patientId },
    { pollingInterval: 2_000 }
  );
  const tests = (history.data || []).filter((entry: any) => entry.isTest);
  const pending = creation.isLoading || controlState.isLoading;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const start = async () => {
    setError("");
    setNotice("");
    requestId.current ||= crypto.randomUUID();
    try {
      await create({
        patientId,
        deviceId,
        delaySeconds,
        requestId: requestId.current,
      }).unwrap();
      requestId.current = null;
      setNotice(
        "Test angelegt. Sobald das Gerät ihn empfängt, erscheint unten der Fortschritt."
      );
      history.refetch();
    } catch {
      setError(
        "Test konnte nicht gestartet werden. Prüfe die Verbindung und deine Berechtigung und versuche es erneut."
      );
    }
  };
  const act = async (key: string, action: string) => {
    setError("");
    setNotice("");
    try {
      await control({ patientId, key, action }).unwrap();
      setNotice(
        action === "cup"
          ? "Becherentnahme gespeichert. Ein verbundenes Gerät verarbeitet das Signal beim nächsten Abgleich."
          : action === "no_cup"
          ? "Rückfrage angefordert – die Wartezeit wird übersprungen, sobald das Gerät den Test empfängt."
          : "Testsignal gespeichert. Der Gerätefortschritt bestätigt die Ausführung."
      );
      history.refetch();
    } catch {
      setError(
        "Aktion nicht möglich. Der Test muss vom Gerät gestartet sein und darf noch nicht abgeschlossen oder abgelaufen sein."
      );
      history.refetch();
    }
  };
  return (
    <section className={styles.root} aria-label="Einnahmeerkennung testen">
      <h3>Einnahmeerkennung testen</h3>
      <p>
        Die Tests laufen auf dem ausgewählten Gerät, auch ohne ANABOX-Verbindung
        oder aktivierte automatische Erkennung. Alarm und Kamera werden
        tatsächlich gestartet. Für den Test keine Medikamente einnehmen.
      </p>
      <div className={styles.controls}>
        <Select
          id="intake-test-device"
          labelText="Gerät"
          value={deviceId}
          onChange={(event) => {
            setSelectedDevice(event.target.value);
            requestId.current = null;
          }}
          disabled={pending}
        >
          {!candidates.length && (
            <SelectItem value="" text="Kein Gerät zugeordnet" />
          )}
          {candidates.map((device: any) => (
            <SelectItem
              key={device.id}
              value={device.id}
              text={
                device.meta?.name || device.name || device.deviceId || device.id
              }
            />
          ))}
        </Select>
        <Select
          id="intake-test-time"
          labelText="Einnahmezeit"
          value={delaySeconds}
          onChange={(event) => {
            setDelaySeconds(Number(event.target.value));
            requestId.current = null;
          }}
          disabled={pending}
        >
          <SelectItem value={0} text="Jetzt" />
          <SelectItem value={30} text="In 30 Sekunden" />
          <SelectItem value={60} text="In 1 Minute" />
        </Select>
        <Button
          kind="primary"
          type="button"
          onClick={start}
          disabled={pending || !deviceId || devices.isError}
        >
          Einnahmezeit testweise auslösen
        </Button>
      </div>
      <ol className={styles.instructions}>
        <li>
          <strong>Test starten</strong>
          <br />
          Gerät auswählen und für den vollständigen Puffer 30 Sekunden Vorlauf abwarten.
        </li>
        <li>
          <strong>Entnahme simulieren</strong>
          <br />
          Danach weitere 50 Sekunden aufnehmen lassen.
        </li>
        <li>
          <strong>Ergebnis ansehen</strong>
          <br />
          Kameraauswertung und Gespräch erscheinen direkt beim Testlauf.
        </li>
      </ol>
      {devices.isError && (
        <Callout
          kind="error"
          title="Geräte konnten nicht geladen werden."
        />
      )}
      {error && (
        <Callout kind="error" title={error} />
      )}
      {notice && (
        <Callout
          kind="info"
          role="status"
          title={notice}
        />
      )}
      {history.isError ? (
        <Callout
          kind="error"
          title="Testfortschritt konnte nicht geladen werden."
        />
      ) : history.isLoading ? (
        <InlineLoading description="Testläufe werden geladen …" />
      ) : tests.length === 0 ? (
        <Empty title="Noch keine Testläufe" />
      ) : (
        tests.map((entry: any, index: number) => {
          const expired = now >= Date.parse(entry.testExpiresAt);
          const cancelled = entry.testControl === "cancel";
          const done =
            entry.progress?.phase === "done" ||
            entry.feedback?.status === "completed" ||
            entry.analysis?.tookMedication;
          const acknowledged = !!entry.startedAt;
          const interactive =
            acknowledged &&
            ["waiting", "recording", "queued"].includes(
              entry.progress?.phase
            ) &&
            !entry.analysis &&
            !entry.problem &&
            !entry.testControl;
          const canSkipWaiting =
            (!entry.progress?.phase ||
              ["waiting", "recording", "queued"].includes(
                entry.progress.phase
              )) &&
            !entry.analysis &&
            !entry.feedback?.completedAt &&
            !entry.testControl;
          const disabled = pending || expired || cancelled || done;
          const lastContact =
            entry.progress?.receivedAt && Date.parse(entry.progress.receivedAt);
          return (
            <Panel as="article" className={styles.test} key={entry.key}>
              <header className={styles.testHeader}>
                <h4>
                  Testlauf ·{" "}
                  {new Date(entry.scheduledAt).toLocaleString("de-DE")}
                </h4>
                <Tag
                  type={
                    cancelled
                      ? "warning"
                      : done
                      ? "success"
                      : expired
                      ? "warning"
                      : "info"
                  }
                >
                  {cancelled
                    ? "Abgebrochen"
                    : done
                    ? "Abgeschlossen"
                    : expired
                    ? "Abgelaufen (15 Minuten)"
                    : phases[entry.progress?.phase] || "Warte auf das Gerät"}
                </Tag>
              </header>
              <p className={styles.testMeta}>
                {lastContact
                  ? `Letzte Geräterückmeldung vor ${Math.max(
                      0,
                      Math.round((now - lastContact) / 1000)
                    )} s · ${
                      entry.analysis?.frameCount ?? entry.progress.frameCount
                    } Frames`
                  : "Noch keine Geräterückmeldung. Becherentnahme und Rückfrage lassen sich trotzdem auslösen. Für Kameraaufnahme und Auswertung muss das Gerät eingeschaltet, gekoppelt und online sein."}
              </p>
              {acknowledged && !entry.cupRemovedAt && !done && (
                <p className={styles.testMeta}>
                  Vorlauf seit Start:{" "}
                  {Math.max(
                    0,
                    Math.round((now - Date.parse(entry.startedAt)) / 1000)
                  )}{" "}
                  s
                </p>
              )}
              {!done && !cancelled && !expired && (
                <Actions className={styles.actions}>
                  {entry.progress?.phase === "recording" && (
                    <Button
                      kind="secondary"
                      type="button"
                      disabled={
                        disabled || !!entry.testControl || !!entry.analysis
                      }
                      onClick={() => act(entry.key, "finish_recording")}
                    >
                      Aufnahme beenden und auswerten
                    </Button>
                  )}
                  <Button
                    kind="secondary"
                    type="button"
                    disabled={
                      disabled || !canSkipWaiting || !!entry.cupRemovedAt
                    }
                    onClick={() => act(entry.key, "cup")}
                  >
                    Becherentnahme simulieren
                  </Button>
                  <Button
                    kind="secondary"
                    type="button"
                    disabled={disabled || !canSkipWaiting}
                    onClick={() => act(entry.key, "no_cup")}
                  >
                    Rückfrage ohne Becherentnahme · Wartezeit überspringen
                  </Button>
                  <Button
                    kind="secondary"
                    type="button"
                    disabled={disabled || !interactive}
                    onClick={() => act(entry.key, "not_detected")}
                  >
                    Einnahme nicht erkannt testen
                  </Button>
                  <Button
                    kind="secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() => act(entry.key, "cancel")}
                  >
                    Test abbrechen
                  </Button>
                </Actions>
              )}
              {entry.testControl === "finish_recording" && (
                <p className={styles.testMeta}>
                  Vorzeitiges Aufnahmeende angefordert. Die Auswertung verwendet
                  die bis dahin aufgenommenen Bilder.
                </p>
              )}
              {entry.problem && (
                <p className={styles.testMeta}>
                  {problems[entry.problem] || entry.problem}
                </p>
              )}
              <IntakeReport
                entry={entry}
                patientId={patientId}
                defaultOpen={index === 0}
              />
            </Panel>
          );
        })
      )}
    </section>
  );
}
