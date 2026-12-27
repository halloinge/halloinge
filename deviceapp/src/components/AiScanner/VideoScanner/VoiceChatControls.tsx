import { useDeviceText } from "@/components/DeviceAddress/context";
import { useEffect, useState } from "react";
import { AppIcon, Button, Modal, TextArea, NativeInput } from "@/components/DeviceUI";
import { IconPlayerPlayFilled, IconPlayerStopFilled } from "@tabler/icons-react";
import styles from "../../LiveMedicationAudioChat/liveMedicationAudioChat.module.scss";
import {
  readStoredBasePrompt,
  resetStoredBasePrompt,
  subscribeToStoredBasePrompt,
  writeStoredBasePrompt,
} from "../../LiveMedicationAudioChat/promptStorage";
import { useGlobal } from "../../Wrapper/GlobalProvider";
import { CONVERSATION_IDLE_MESSAGE } from "../../LiveMedicationAudioChat/conversationInactivity";
// import { useDeviceControl } from "../../DeviceControl";

export default function VoiceChatControls() {
  const t = useDeviceText();
  const { voiceChatController, setVoiceChatController } = useGlobal();
  // const { changeVolume, effectiveVolumePercent } = useDeviceControl();
  const {
    isRecording,
    isConnecting,
    isWaiting,
    isSpeaking,
    isAssistantTurnActive,
    listenAfterAssistantOnly,
    conversationHistory,
    lastUserText,
    lastAiText,
    conclusion,
    error,
  } = voiceChatController;
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
  const [promptDraft, setPromptDraft] = useState(readStoredBasePrompt);

  useEffect(() => {
    const storedPrompt = readStoredBasePrompt();
    setPromptDraft(storedPrompt);

    return subscribeToStoredBasePrompt((nextPrompt) => {
      setPromptDraft(nextPrompt);
    });
  }, []);

  const patchVoiceChatController = (
    patch: Partial<typeof voiceChatController>,
  ) => {
    setVoiceChatController((current) => ({ ...current, ...patch }));
  };

  const start = () => {
    patchVoiceChatController({
      purpose: "medication",
      startRequestSignal: Date.now(),
    });
  };

  const stop = () => {
    patchVoiceChatController({
      stopRequestSignal: Date.now(),
    });
  };

  const savePrompt = () => {
    const nextPrompt = writeStoredBasePrompt(promptDraft);
    setPromptDraft(nextPrompt);
    setIsPromptModalOpen(false);
  };

  const resetPrompt = () => {
    const nextPrompt = resetStoredBasePrompt();
    setPromptDraft(nextPrompt);
  };

  return (
    <div className={styles.root}>
      <div className={styles.controls}>
        <Button
          onClick={start}
          disabled={isRecording || isConnecting}
          icon={<AppIcon icon={IconPlayerPlayFilled} />}
        >
          {conclusion ? "Neu starten" : "Start"}
        </Button>
        <Button
          onClick={stop}
          disabled={!isRecording && !isConnecting}
          icon={<AppIcon icon={IconPlayerStopFilled} />}
        >
          Stop
        </Button>
        <Button onClick={() => setIsPromptModalOpen(true)}>
          Prompt bearbeiten
        </Button>
        <label className={styles.checkboxRow}>
          <NativeInput
            type="checkbox"
            checked={listenAfterAssistantOnly}
            onChange={(event) =>
              patchVoiceChatController({
                listenAfterAssistantOnly: event.target.checked,
              })
            }
          />
          <span>Erst zuhören, wenn Avatar fertig ist</span>
        </label>
      </div>

      <div className={styles.status}>
        {conclusion
          ? "✓ Abgeschlossen"
          : isConnecting
          ? "⏳ Verbinde…"
          : isRecording && listenAfterAssistantOnly && isAssistantTurnActive
          ? "⏸ Mikrofon pausiert, bis Avatar fertig ist"
          : isWaiting
          ? "💭 Antwort wird generiert…"
          : isRecording
          ? isSpeaking
            ? "🎤 Höre zu…"
            : t("⏸ Dialog aktiv – Sprich jetzt")
          : voiceChatController.endedReason === "inactivity"
          ? CONVERSATION_IDLE_MESSAGE
          : "Bereit zum Start"}
      </div>

      {error ? <div className={styles.error}>⚠️ {error}</div> : null}

      <Modal
        open={isPromptModalOpen}
        title="Basis-Prompt anpassen"
        onClose={() => setIsPromptModalOpen(false)}
        actions={
          <>
            <Button kind="secondary" onClick={resetPrompt}>Zurücksetzen</Button>
            <Button onClick={savePrompt}>Speichern</Button>
          </>
        }
      >
        <p>Der gespeicherte Text wird lokal im Browser abgelegt und für neue Gespräche wiederverwendet.</p>
        <div className={styles.promptEditor}>
          <TextArea
            id="live-medication-audio-chat-prompt"
            labelText="Basis-Prompt"
            helperText="Zusatzkontext wird weiterhin automatisch darunter angehängt."
            rows={18}
            value={promptDraft}
            onChange={(event) => setPromptDraft(event.target.value)}
          />
        </div>
      </Modal>

      <div className={styles.conversationArea}>
        {conversationHistory.map((msg, idx) => (
          <div
            key={idx}
            className={
              msg.role === "user" ? styles.userMessage : styles.aiMessage
            }
          >
            <div className={styles.messageLabel}>
              {msg.role === "user" ? t("Du:") : "Arzt:"}
            </div>
            <div className={styles.messageText}>{msg.text}</div>
          </div>
        ))}

        {lastUserText &&
        !conversationHistory.some((m) => m.text === lastUserText) ? (
          <div className={styles.userMessage}>
            <div className={styles.messageLabel}>{t("Du:")}</div>
            <div className={styles.messageText}>{lastUserText}</div>
          </div>
        ) : null}

        {lastAiText && !conclusion ? (
          <div className={styles.aiMessage}>
            <div className={styles.messageLabel}>Avatar:</div>
            <div className={styles.messageText}>{lastAiText}</div>
          </div>
        ) : null}
      </div>

      {conclusion ? (
        <div className={styles.conclusion}>✓ Ergebnis: {conclusion}</div>
      ) : null}
    </div>
  );
}
