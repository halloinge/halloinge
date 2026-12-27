import { useDeviceText } from "@/components/DeviceAddress/context";
import React from "react";
import { AppIcon, Button } from "@/components/DeviceUI";
import { IconCamera, IconEyeOff, IconPlayerStopFilled } from "@tabler/icons-react";
import { useGlobal } from "../../Wrapper/GlobalProvider";
import ScenarioStatusList from "./ScenarioStatusList";
import styles from "./videoScan.module.scss";
import { SCENARIO_TEXT, ScenarioId } from "./videoScan.shared";

type Props = {
  activeScenario: ScenarioId | null;
  scenarioStatusItems: string[];
  showMedicationOverview: boolean;
  nextIntakeTimeLabel: string;
  nextMedicationName: string | null;
  openTodayEntriesCount: number;
  onHide: () => void;
  onStopFallDetection?: () => void;
  onSkipStatus?: (item: string) => void;
  onOpenCameraSettings: () => void;
  isFallDetectionRecording?: boolean;
  isFallDetectionBusy?: boolean;
};

export default function ScenarioPanel({
  activeScenario,
  scenarioStatusItems,
  showMedicationOverview,
  nextIntakeTimeLabel,
  nextMedicationName,
  openTodayEntriesCount,
  onHide,
  onStopFallDetection,
  onSkipStatus,
  onOpenCameraSettings,
  isFallDetectionRecording = false,
  isFallDetectionBusy = false,
}: Props) {
  const t = useDeviceText();
  const { voiceChatController } = useGlobal();

  if (!activeScenario) {
    return null;
  }

  const activeScenarioText = SCENARIO_TEXT[activeScenario];
  const isChatScenario = activeScenario === "scenario3";
  const isFallDetectionScenario = activeScenario === "scenario7";
  const fallDetectionStopLabel = isFallDetectionRecording
    ? "Aufnahme stoppen"
    : isFallDetectionBusy
    ? "Analyse läuft"
    : "Sturzerkennung stoppen";
  const {
    conversationHistory,
    lastUserText,
    lastAiText,
    conclusion,
    isConnecting,
    isRecording,
    isWaiting,
    isSpeaking,
    isAssistantTurnActive,
  } = voiceChatController;
  const showPendingUserText =
    lastUserText &&
    !conversationHistory.some(
      (message) => message.role === "user" && message.text === lastUserText,
    );
  const chatStatus = conclusion
    ? "Abgeschlossen"
    : isConnecting
    ? "Verbinde"
    : isWaiting
    ? "Antwort wird vorbereitet"
    : isAssistantTurnActive
    ? "Avatar spricht"
    : isSpeaking
    ? "Du sprichst"
    : isRecording
    ? "Hört zu"
    : "Bereit";

  return (
    <div className={styles.scenarioPanel}>
      <div className={styles.scenarioHeader}>
        <div>
          <h3>{activeScenarioText.title}</h3>
          <p>{activeScenarioText.description}</p>
        </div>
        <div className={styles.scenarioActions}>
          {isFallDetectionScenario && onStopFallDetection ? (
            <Button
              onClick={onStopFallDetection}
              disabled={isFallDetectionBusy && !isFallDetectionRecording}
              icon={<AppIcon icon={IconPlayerStopFilled} />}
            >
              {fallDetectionStopLabel}
            </Button>
          ) : null}
          <Button
            onClick={onOpenCameraSettings}
            icon={<AppIcon icon={IconCamera} />}
          >
            Kamera öffnen
          </Button>
          <Button onClick={onHide} icon={<AppIcon icon={IconEyeOff} />}>
            Szenario ausblenden
          </Button>
        </div>
      </div>

      {scenarioStatusItems.length > 0 ? (
        <ScenarioStatusList items={scenarioStatusItems} onSkipStatus={onSkipStatus} />
      ) : null}

      {isChatScenario ? (
        <div className={styles.scenarioChatTranscript}>
          <div className={styles.scenarioChatHeader}>
            <span>Chat</span>
            <small>{t(chatStatus)}</small>
          </div>
          <div className={styles.scenarioChatMessages}>
            {conversationHistory.length === 0 && !lastAiText && !lastUserText ? (
              <div className={styles.scenarioChatEmpty}>
                Der Dialog startet gleich.
              </div>
            ) : null}
            {conversationHistory.map((message, index) => (
              <div
                key={`${message.role}-${index}-${message.text}`}
                className={`${styles.scenarioChatMessage} ${
                  message.role === "user"
                    ? styles.scenarioChatUserMessage
                    : styles.scenarioChatAssistantMessage
                }`}
              >
                <span className={styles.scenarioChatRole}>
                  {message.role === "user" ? t("Du") : "Avatar"}
                </span>
                <span>{message.text}</span>
              </div>
            ))}
            {showPendingUserText ? (
              <div
                className={`${styles.scenarioChatMessage} ${styles.scenarioChatUserMessage}`}
              >
                <span className={styles.scenarioChatRole}>{t("Du")}</span>
                <span>{lastUserText}</span>
              </div>
            ) : null}
            {lastAiText && !conclusion ? (
              <div
                className={`${styles.scenarioChatMessage} ${styles.scenarioChatAssistantMessage}`}
              >
                <span className={styles.scenarioChatRole}>Avatar</span>
                <span>{lastAiText}</span>
              </div>
            ) : null}
            {conclusion ? (
              <div className={styles.scenarioChatConclusion}>
                Ergebnis: {conclusion}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {showMedicationOverview ? (
        <div className={styles.medicationOverview}>
          <div className={styles.medicationOverviewCard}>
            <div className={styles.medicationOverviewTitle}>
              Medikationsübersicht
            </div>
            <div className={styles.medicationOverviewNextIntake}>
              Nächste Einnahme: {nextIntakeTimeLabel}
            </div>
            {nextMedicationName ? (
              <div className={styles.medicationOverviewMedicationName}>
                {nextMedicationName}
              </div>
            ) : null}
            <div className={styles.medicationOverviewHint}>
              {openTodayEntriesCount > 0
                ? `${openTodayEntriesCount} Einnahme${
                    openTodayEntriesCount === 1 ? "" : "n"
                  } heute noch offen`
                : "Heute keine offene Einnahme hinterlegt"}
            </div>
          </div>
        </div>
      ) : (
        <p className={styles.scenarioHint}>
          {t("Für Kamera- und Vision-Tests kannst du zusätzlich darunter den Scan manuell starten.")}</p>
      )}
    </div>
  );
}
