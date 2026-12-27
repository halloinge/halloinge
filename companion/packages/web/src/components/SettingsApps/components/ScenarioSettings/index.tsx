import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCheck, IconHome, IconPlayerPlay } from "@tabler/icons-react";
import {
  Accordion,
  AccordionItem,
  Actions,
  Button,
  Callout,
  Checkbox,
  ConnectionStatus,
  Empty,
  Panel,
} from "ui";
import { useSelector } from "react-redux";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import styles from "../../styles.module.scss";

type ScenarioId =
  | "scenario1"
  | "scenario2"
  | "scenario3"
  | "scenario4"
  | "scenario5"
  | "scenario6"
  | "scenario7";

type ScenarioState = {
  activeScenario: ScenarioId | null;
  title: string | null;
  phase: "idle" | "scheduled" | "running" | "completed" | "failed";
  statusItems: string[];
  delayEnabled: boolean;
  cameraEnabled: boolean;
  scanning: boolean;
  processing: boolean;
  capturedFrames: number;
  canConfirmIntake: boolean;
  detection: {
    mode: string;
    run: {
      id: string;
      flow: string;
      trigger: string;
      startedAt: string;
    } | null;
    result: Record<string, unknown> | null;
    logs: Array<{
      id: string;
      timestamp: string;
      level: "info" | "success" | "warning" | "error";
      stage: string;
      message: string;
      details?: Record<string, unknown>;
    }>;
  };
  chat: {
    status: string;
    lastUserText: string | null;
    lastAiText: string | null;
    conclusion: string | null;
    error: string | null;
  } | null;
  updatedAt: string;
};

const scenarios: Array<{
  id: ScenarioId;
  title: string;
  description: string;
}> = [
  {
    id: "scenario1",
    title: "Reguläre Medikamenteneinnahme",
    description: "Erinnerung, Aufnahme und Verifikation vollständig testen.",
  },
  {
    id: "scenario2",
    title: "Entnahme ohne Einnahme",
    description: "Eine Entnahme ohne erkannte Einnahme simulieren.",
  },
  {
    id: "scenario3",
    title: "Rückfrage-Chat",
    description: "Den Sprachdialog zur Medikamenteneinnahme starten.",
  },
  {
    id: "scenario4",
    title: "Vergessene Einnahme",
    description:
      "Die erneute Erinnerung nach einer versäumten Einnahme testen.",
  },
  {
    id: "scenario5",
    title: "Medikationsübersicht",
    description: "Die Übersicht der geplanten Einnahmen am Gerät anzeigen.",
  },
  {
    id: "scenario6",
    title: "Warnhinweis zur Einnahme",
    description: "Den großen roten Warnhinweis samt Hinweiston auslösen.",
  },
  {
    id: "scenario7",
    title: "Sturzerkennung",
    description: "Kameraaufnahme und Sturz-Verifikation gezielt starten.",
  },
];

const phaseLabels: Record<ScenarioState["phase"], string> = {
  idle: "Bereit",
  scheduled: "Start geplant",
  running: "Läuft",
  completed: "Abgeschlossen",
  failed: "Fehlgeschlagen",
};

function isScenarioState(value: unknown): value is ScenarioState {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof (value as ScenarioState).phase === "string" &&
    Array.isArray((value as ScenarioState).statusItems),
  );
}

function timeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function probabilityLabel(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const normalized = value <= 1 ? value * 100 : value;
  const percentage = Math.max(0, Math.min(100, normalized));
  return `${Math.round(percentage)} %`;
}

function resultText(result: Record<string, unknown> | null): string | null {
  if (!result) return null;
  for (const key of ["reason", "answer", "conclusion", "summary"]) {
    const value = result[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export default function ScenarioSettings({ patient }: { patient: any }) {
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const patientDevices = deviceQuery.currentData || [];
  const device = patientDevices.find(
    (candidate: any) => candidate?.kind === "avatarmediki",
  );
  const deviceId = device?.id as string | undefined;
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined,
  );
  const scenarioState = isScenarioState(liveDevice?.state?.scenario)
    ? liveDevice.state.scenario
    : null;
  const scenarioResult = scenarioState?.detection.result || null;
  const scenarioProbability = probabilityLabel(scenarioResult?.probability);
  const scenarioReason = resultText(scenarioResult);
  const [delayed, setDelayed] = useState(false);
  const [pendingScenario, setPendingScenario] = useState<ScenarioId | null>(
    null,
  );
  const [confirmingIntake, setConfirmingIntake] = useState(false);
  const [blankingScreen, setBlankingScreen] = useState(false);
  const [commandMessage, setCommandMessage] = useState("");
  const [commandError, setCommandError] = useState("");

  const startScenario = async (scenarioId: ScenarioId) => {
    if (!deviceId) return;
    setPendingScenario(scenarioId);
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "scenario.start",
        payload: { scenarioId, delayed },
      });
      const scenario = scenarios.find(({ id }) => id === scenarioId);
      setCommandMessage(`${scenario?.title || scenarioId} wurde gestartet.`);
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Das Szenario konnte nicht gestartet werden.",
      );
    } finally {
      setPendingScenario(null);
    }
  };

  const confirmIntake = async () => {
    if (!deviceId) return;
    setConfirmingIntake(true);
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "scenario.intake.confirm",
      });
      setCommandMessage("Die Einnahme wurde am Gerät bestätigt.");
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Die Einnahme konnte nicht bestätigt werden.",
      );
    } finally {
      setConfirmingIntake(false);
    }
  };

  const showBlankScreen = async () => {
    if (!deviceId) return;
    setBlankingScreen(true);
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "screen.blank",
      });
      setCommandMessage("Das Gerät zeigt jetzt den leeren Bildschirm.");
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Der leere Bildschirm konnte nicht geöffnet werden.",
      );
    } finally {
      setBlankingScreen(false);
    }
  };

  return (
    <AppSettingsPanel title="Szenarien">
      <p>
        Starten Sie die Tests direkt auf dem Gerät und verfolgen Sie
        Status, Erkennungspipeline und technische Details live.
      </p>

      {!deviceId ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          <ConnectionStatus name={device?.meta?.name || "Hallo Inge"} online={liveDevice?.online}
            updated={liveDevice?.changedAt ? timeLabel(liveDevice.changedAt) : undefined} />

          <Actions className={styles.scenarioToolbar}>
            <Checkbox
              checked={delayed}
              onChange={(event) => setDelayed(event.currentTarget.checked)}
              id={`scenariosettings-field-1`}
              wrapperClassName={styles.scenarioDelayToggle}
              labelText="Start am Gerät um 30 Sekunden verzögern"
            />
            <Button
              kind="secondary"
              type="button"
              disabled={
                !liveDevice?.online ||
                pendingScenario !== null ||
                confirmingIntake ||
                blankingScreen
              }
              onClick={() => void showBlankScreen()}
            >
              <AppIcon icon={IconHome} />
              {blankingScreen ? "Wechselt…" : "Leerer Bildschirm"}
            </Button>
          </Actions>

          <div className={styles.scenarioGrid}>
            {scenarios.map((scenario, index) => (
              <Panel as="article" key={scenario.id} className={styles.scenarioCard}>
                <span className={styles.scenarioNumber}>{index + 1}</span>
                <div>
                  <h3>{scenario.title}</h3>
                  <p>{scenario.description}</p>
                </div>
                <Button
                  kind="secondary"
                  type="button"
                  disabled={
                    !liveDevice?.online ||
                    pendingScenario !== null ||
                    confirmingIntake ||
                    blankingScreen
                  }
                  onClick={() => void startScenario(scenario.id)}
                >
                  <AppIcon icon={IconPlayerPlay} />
                  {pendingScenario === scenario.id ? "Startet…" : "Starten"}
                </Button>
              </Panel>
            ))}
          </div>

          {commandMessage ? (
            <Callout kind="success">{commandMessage}</Callout>
          ) : null}
          {commandError ? (
            <Callout
              kind="error"
              role="alert"
              title={<> {commandError} </>}
            />
          ) : null}

          <Panel as="section" className={styles.scenarioLivePanel}>
            <header>
              <div>
                <span>Live-Debug</span>
                <h3>{scenarioState?.title || "Kein Szenario aktiv"}</h3>
              </div>
              <span
                className={`${styles.scenarioPhase} ${
                  scenarioState
                    ? styles[`scenarioPhase_${scenarioState.phase}`]
                    : styles.scenarioPhase_idle
                }`}
              >
                {scenarioState
                  ? phaseLabels[scenarioState.phase]
                  : liveDevice?.online
                    ? "Warte auf Gerätedaten"
                    : "Offline"}
              </span>
            </header>

            {scenarioState ? (
              <>
                <dl className={styles.scenarioMetrics}>
                  <div>
                    <dt>Kamera</dt>
                    <dd>{scenarioState.cameraEnabled ? "Bereit" : "Aus"}</dd>
                  </div>
                  <div>
                    <dt>Aufnahme</dt>
                    <dd>{scenarioState.scanning ? "Läuft" : "Inaktiv"}</dd>
                  </div>
                  <div>
                    <dt>Verarbeitung</dt>
                    <dd>{scenarioState.processing ? "Läuft" : "Inaktiv"}</dd>
                  </div>
                  <div>
                    <dt>Frames</dt>
                    <dd>{scenarioState.capturedFrames}</dd>
                  </div>
                  <div>
                    <dt>Modus</dt>
                    <dd>{scenarioState.detection.mode}</dd>
                  </div>
                  <div>
                    <dt>Aktualisiert</dt>
                    <dd>{timeLabel(scenarioState.updatedAt)}</dd>
                  </div>
                </dl>

                {scenarioState.activeScenario &&
                (scenarioProbability || scenarioReason) ? (
                  <section className={styles.scenarioResult}>
                    <h4>Begründung</h4>
                    {scenarioProbability ? (
                      <p className={styles.scenarioResultProbability}>
                        <strong>Wahrscheinlichkeit:</strong>{" "}
                        <b>{scenarioProbability}</b>
                      </p>
                    ) : null}
                    {scenarioReason ? <p>{scenarioReason}</p> : null}
                  </section>
                ) : null}

                {scenarioState.activeScenario === "scenario1" ? (
                  <div className={styles.scenarioRemoteAction}>
                    <div>
                      <strong>Einnahme bestätigen</strong>
                      <span>
                        Löst den sichtbaren „Eingenommen“-Button direkt am
                        Gerät aus.
                      </span>
                    </div>
                    <Button
                      kind="secondary"
                      type="button"
                      disabled={
                        !liveDevice?.online ||
                        !scenarioState.canConfirmIntake ||
                        confirmingIntake ||
                        pendingScenario !== null ||
                        blankingScreen
                      }
                      onClick={() => void confirmIntake()}
                    >
                      <AppIcon icon={IconCheck} />
                      {confirmingIntake ? "Bestätigt…" : "Eingenommen"}
                    </Button>
                  </div>
                ) : null}

                {scenarioState.statusItems.length ? (
                  <div className={styles.scenarioStatusBlock}>
                    <h4>Ablauf</h4>
                    <ol>
                      {scenarioState.statusItems.map((item, index) => (
                        <li key={`${index}-${item}`}>{item}</li>
                      ))}
                    </ol>
                  </div>
                ) : null}

                {scenarioState.chat ? (
                  <div className={styles.scenarioChatDebug}>
                    <h4>Chat · {scenarioState.chat.status}</h4>
                    {scenarioState.chat.lastUserText ? (
                      <p>
                        <strong>Person:</strong>{" "}
                        {scenarioState.chat.lastUserText}
                      </p>
                    ) : null}
                    {scenarioState.chat.lastAiText ? (
                      <p>
                        <strong>Avatar:</strong> {scenarioState.chat.lastAiText}
                      </p>
                    ) : null}
                    {scenarioState.chat.conclusion ? (
                      <p>
                        <strong>Ergebnis:</strong>{" "}
                        {scenarioState.chat.conclusion}
                      </p>
                    ) : null}
                    {scenarioState.chat.error ? (
                      <Callout
                        kind="error"
                        role="alert"
                        title={<> {scenarioState.chat.error} </>}
                      />
                    ) : null}
                  </div>
                ) : null}

                <div className={styles.scenarioPipelineLog}>
                  <h4>Pipeline-Protokoll</h4>
                  {scenarioState.detection.logs.length ? (
                    <ul>
                      {scenarioState.detection.logs.map((entry) => (
                        <li key={entry.id} data-level={entry.level}>
                          <time>{timeLabel(entry.timestamp)}</time>
                          <strong>{entry.stage}</strong>
                          <span>{entry.message}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty compact>Noch keine Pipeline-Einträge.</Empty>
                  )}
                </div>

                <Accordion mountOnEnter>
                  <AccordionItem header={<> Technische Rohdaten </>}>
                    <pre>{JSON.stringify(scenarioState, null, 2)}</pre>
                  </AccordionItem>
                </Accordion>
              </>
            ) : (
              <p>
                {liveDevice?.online
                  ? "Das Gerät ist verbunden; der erste Status wird angefordert."
                  : "Verbinden Sie das Gerät, um Szenarien zu starten und Live-Daten zu sehen."}
              </p>
            )}
          </Panel>
        </>
      )}
    </AppSettingsPanel>
  );
}
