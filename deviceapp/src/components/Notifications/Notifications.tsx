import { useDeviceText } from "@/components/DeviceAddress/context";
import React, { useEffect, useRef, useState } from "react";
import styles from "./notifications.module.scss";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { IconBrain, IconDroplet, IconMessageDots } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import Smilie, { type SmilieExpression } from "../Smilie";
import MedicationChatStatus from "./MedicationChatStatus";
import { getMedicationChatStatusMode } from "./medicationChatState";
import { getNotificationDebugVariant } from "./notificationDebugVariants";
import {
  useDeviceControl,
  useRegisterActiveAppControls,
} from "../DeviceControl";
import { AccessibleButton, ActionGroup, ReturnButton } from "@/components/DeviceUI";
import { intakeAlarmVolume, INTAKE_ALARM_PLAY_MS, INTAKE_ALARM_PAUSE_MS } from "../MedicationIntake/intakePresentation";

const WARNING_ALARM_PAUSE_MS = 60 * 1000;
const WARNING_ALARM_PLAY_MS = 10 * 1000;
const MEDICATION_CHAT_TITLE = "Rückfragen zu deiner Medikationseinnahme";
const NOTIFICATION_SMILIE_STATUS_EXPRESSIONS: Partial<
  Record<string, SmilieExpression>
> = {
  info: "neutral",
  reminder: "smilie-tilted-mouth",
  success: "smilie",
  error: "sad",
  warning: "alert",
  question: "smilie-tilted-mouth",
};

function getNotificationSmilieExpression(status: unknown): SmilieExpression {
  if (typeof status !== "string") {
    return "neutral";
  }

  return NOTIFICATION_SMILIE_STATUS_EXPRESSIONS[status] ?? "neutral";
}

function hasNotificationSmilie(status: unknown) {
  return (
    typeof status === "string" &&
    Object.prototype.hasOwnProperty.call(
      NOTIFICATION_SMILIE_STATUS_EXPRESSIONS,
      status,
    )
  );
}

function voiceActionLabel(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return normalized || fallback;
}

type EffectiveInfo = {
  status?: string;
  title?: string;
  chatStatus?: unknown;
  [key: string]: unknown;
};

function isMedicationChatQuestion(info: EffectiveInfo | undefined) {
  return info?.medicationChat === true ||
    (info?.status === "question" &&
      (info?.title === MEDICATION_CHAT_TITLE ||
        info?.title === "Rückfragen zu deiner Medikamenteneinnahme"));
}

export default function Notifications() {
  const t = useDeviceText();
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const effectiveVolumePercentRef = useRef(effectiveVolumePercent);
  const warningAudioRef = useRef<HTMLAudioElement | null>(null);
  const warningVolumeFactorRef = useRef(1);
  const notificationAudioRef = useRef<HTMLAudioElement | null>(null);
  const {
    globalInfo,
    setGlobalInfo,
    activeIntakeTime,
    globalSettings,
    setGlobalSettings,
    voiceChatController,
    setVoiceChatController,
    cameraActive,
  } = useGlobal();
  const [isReasonOverlayOpen, setIsReasonOverlayOpen] = useState(false);
  const debugVariant = getNotificationDebugVariant(
    globalSettings?.notificationDebugVariant,
  );
  const isDebugMode = Boolean(globalSettings?.notificationDebugEnabled);
  const globalInfoSoundDisabled = Boolean(
    globalSettings?.globalInfoSoundDisabled,
  );
  const effectiveInfo = isDebugMode ? debugVariant.globalInfo : globalInfo;
  const effectiveActiveIntakeTime =
    isDebugMode && debugVariant.activeIntakeTime
      ? Date.now()
      : activeIntakeTime;
  const reasonOverlayTitleId = "notification-reason-title";
  const reasonOverlayDescriptionId = "notification-reason-description";
  const reasonOverlayId = "notification-reason-overlay";
  const details =
    typeof effectiveInfo?.details === "string" ? effectiveInfo.details : "";
  const actionLabel =
    typeof effectiveInfo?.actionLabel === "string"
      ? effectiveInfo.actionLabel
      : "";
  const actionHandler =
    typeof effectiveInfo?.onAction === "function"
      ? effectiveInfo.onAction
      : isDebugMode && actionLabel
      ? () => undefined
      : undefined;
  const actions = Array.isArray(effectiveInfo?.actions)
    ? effectiveInfo.actions.flatMap((candidate: unknown) => {
        if (
          !candidate ||
          typeof candidate !== "object" ||
          !("label" in candidate) ||
          !("onAction" in candidate) ||
          typeof candidate.label !== "string" ||
          typeof candidate.onAction !== "function"
        ) {
          return [];
        }
        return [
          {
            label: candidate.label,
            onAction: candidate.onAction,
            kind:
              "kind" in candidate && candidate.kind === "secondary"
                ? ("secondary" as const)
                : ("primary" as const),
          },
        ];
      })
    : [];
  const reasonText =
    typeof effectiveInfo?.reasonText === "string"
      ? effectiveInfo.reasonText
      : "";
  const reasonProbability =
    typeof effectiveInfo?.reasonProbability === "number"
      ? effectiveInfo.reasonProbability
      : null;
  const hasReasonOverlay = Boolean(reasonText) || reasonProbability !== null;
  const formattedReasonProbability =
    reasonProbability !== null ? `${Math.round(reasonProbability)}%` : "";
  const isChatQuestion = isMedicationChatQuestion(effectiveInfo);
  const dismissNotification = () => {
    if (isReasonOverlayOpen) {
      setIsReasonOverlayOpen(false);
      return;
    }
    if (isChatQuestion && !isDebugMode && typeof effectiveInfo?.onDismiss !== "function") {
      setVoiceChatController((current) => ({
        ...current,
        autoStartSignal: 0,
        stopRequestSignal: current.stopRequestSignal + 1,
      }));
    }
    if (typeof effectiveInfo?.onDismiss === "function") effectiveInfo.onDismiss();
    else if (isDebugMode) setGlobalSettings((current) => ({ ...current, notificationDebugEnabled: false }));
    else setGlobalInfo({});
  };
  const chatTitle = isChatQuestion && !isDebugMode
    ? voiceChatController.error
      ? "Die Sprachverbindung ist fehlgeschlagen."
      : voiceChatController.isConnecting
        ? "Die Sprachverbindung wird aufgebaut …"
        : voiceChatController.isPlayingAudio
          ? "Das Gerät spricht."
          : voiceChatController.isWaiting
            ? "Die Antwort wird vorbereitet …"
          : voiceChatController.isRecording
            ? voiceChatController.isSpeaking ? "Du sprichst." : "Du kannst jetzt antworten."
            : effectiveInfo?.title
    : effectiveInfo?.title;
  const retryMedicationChat = () => setVoiceChatController((current) => ({
    ...current,
    error: null,
    autoStartSignal: 0,
    startRequestSignal: current.startRequestSignal + 1,
  }));
  const canRetryMedicationChat = isChatQuestion && Boolean(voiceChatController.error) && !isDebugMode;
  const medicationChatStatus = getMedicationChatStatusMode(
    voiceChatController,
    effectiveInfo?.chatStatus,
  );
  const isIntakeNotification = typeof effectiveInfo?.intakeOccurrence === "string";
  const isIntakeCaution = isIntakeNotification && ["warning", "error"].includes(effectiveInfo?.status || "");
  const isIntakeReminder = isIntakeNotification && String(effectiveInfo?.intakeOccurrence).startsWith("reminder:");
  const notificationSmilieExpression = isIntakeCaution || isIntakeReminder
    ? "smilie-tilted-mouth"
    : getNotificationSmilieExpression(effectiveInfo?.status);
  const notificationHasSmilie =
    hasNotificationSmilie(effectiveInfo?.status) && !isChatQuestion;
  const notificationSmilieTitle = notificationHasSmilie
    ? `${effectiveInfo?.status} Smilie`
    : "Notification Smilie";
  const notificationStatus = effectiveInfo?.status;
  const isHomeScreenPresentation =
    effectiveInfo?.dailyRoutinePresentation === "home" || effectiveInfo?.intakePresentation === "home";
  const isNotificationVisible = Boolean(
    !isHomeScreenPresentation &&
      (effectiveActiveIntakeTime ||
      (notificationStatus &&
        !["empty", "idle", "not-listening", "scene"].includes(
          notificationStatus,
        ))),
  );
  const isUrgentNotification =
    notificationStatus === "warning" || notificationStatus === "error";
  const isAlarmNotification =
    isNotificationVisible && effectiveInfo?.sound === "alarmclock.mp3";

  const classes = `${styles.recordingAnimation} ${
    effectiveInfo?.status ? styles[effectiveInfo?.status] : ""
  } ${isChatQuestion ? styles.questionChat : ""} ${
    effectiveActiveIntakeTime ? styles.activeIntakeTime : ""
  } ${isAlarmNotification ? styles.alarmNotification : ""} ${isIntakeNotification ? styles.intakeNotification : ""} ${!isNotificationVisible ? styles.notificationHidden : ""}`;

  useEffect(() => {
    if (!globalInfo?.dismissAfterMs) return;
    const shownInfo = globalInfo;
    const timer = window.setTimeout(() => {
      setGlobalInfo(current => current === shownInfo ? {} : current);
    }, globalInfo.dismissAfterMs);
    return () => window.clearTimeout(timer);
  }, [globalInfo, setGlobalInfo]);

  useEffect(() => {
    // clear global info after some time
    if (!globalInfo?.status) return;
    const timer = setTimeout(() => {
      // clear only if status is not 'recording'
      if (globalInfo?.status === "scene") {
        // @ts-ignore
        setGlobalInfo({
          status: "idle",
          title: "",
        });
      }
    }, 3000);
    return () => clearTimeout(timer);
  }, [globalInfo?.status, setGlobalInfo]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      globalInfoSoundDisabled ||
      globalInfo?.sound !== "alarmclock.mp3" ||
      globalInfo?.status !== "warning"
    ) {
      return;
    }

    let isCancelled = false;
    let nextPlayTimeoutId: number | undefined;
    let stopPlaybackTimeoutId: number | undefined;
    let rampIntervalId: number | undefined;
    const staged = globalInfo.soundProfile === "staged-intake";
    const soundAt = globalInfo.intakeSoundWindow?.startsAt ?? NaN;
    const questionAt = globalInfo.intakeSoundWindow?.endsAt ?? NaN;
    const volumeFactor = (elapsedMs: number) => staged
      ? intakeAlarmVolume(100, elapsedMs, Date.now(), soundAt, questionAt) : 1;
    const audio = new Audio("/alarmclock.mp3");
    warningVolumeFactorRef.current = volumeFactor(0);
    audio.volume = effectiveVolumePercentRef.current / 100 * warningVolumeFactorRef.current;
    warningAudioRef.current = audio;

    const clearStopPlaybackTimer = () => {
      window.clearInterval(rampIntervalId);
      rampIntervalId = undefined;
      if (stopPlaybackTimeoutId !== undefined) {
        window.clearTimeout(stopPlaybackTimeoutId);
        stopPlaybackTimeoutId = undefined;
      }
    };

    const scheduleNextPlay = (delayMs: number) => {
      nextPlayTimeoutId = window.setTimeout(() => {
        playWarningSound();
      }, delayMs);
    };

    const finishWarningSoundPlay = () => {
      clearStopPlaybackTimer();

      if (isCancelled) {
        return;
      }

      audio.pause();
      audio.currentTime = 0;
      scheduleNextPlay(staged ? INTAKE_ALARM_PAUSE_MS : WARNING_ALARM_PAUSE_MS);
    };

    const playWarningSound = () => {
      clearStopPlaybackTimer();
      audio.currentTime = 0;
      warningVolumeFactorRef.current = volumeFactor(0);
      audio.volume = effectiveVolumePercentRef.current / 100 * warningVolumeFactorRef.current;
      void audio
        .play()
        .then(() => {
          if (isCancelled) {
            audio.pause();
            return;
          }
          if (staged) {
            const startedAt = performance.now();
            rampIntervalId = window.setInterval(() => {
              warningVolumeFactorRef.current = volumeFactor(performance.now() - startedAt);
              audio.volume = effectiveVolumePercentRef.current / 100 * warningVolumeFactorRef.current;
            }, 100);
          }
          stopPlaybackTimeoutId = window.setTimeout(() => {
            finishWarningSoundPlay();
          }, staged ? INTAKE_ALARM_PLAY_MS : WARNING_ALARM_PLAY_MS);
        })
        .catch(() => {
          // ignore autoplay failures
          finishWarningSoundPlay();
        });
    };

    audio.addEventListener("ended", finishWarningSoundPlay);
    playWarningSound();

    return () => {
      isCancelled = true;
      if (nextPlayTimeoutId !== undefined) {
        window.clearTimeout(nextPlayTimeoutId);
      }
      clearStopPlaybackTimer();
      audio.removeEventListener("ended", finishWarningSoundPlay);
      audio.pause();
      audio.currentTime = 0;
      if (warningAudioRef.current === audio) warningAudioRef.current = null;
    };
  }, [globalInfo?.sound, globalInfo?.status, globalInfo?.soundProfile, globalInfo?.intakeSoundWindow?.startsAt, globalInfo?.intakeSoundWindow?.endsAt, globalInfo?.intakeOccurrence, globalInfoSoundDisabled]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      globalInfoSoundDisabled ||
      !globalInfo?.sound
    ) {
      return;
    }

    // warning alarm repetition is handled by the effect above
    if (
      globalInfo.sound === "alarmclock.mp3" &&
      globalInfo?.status === "warning"
    ) {
      return;
    }

    const audio = new Audio(`/${globalInfo.sound}`);
    audio.volume = effectiveVolumePercentRef.current / 100;
    notificationAudioRef.current = audio;
    void audio.play().catch(() => {
      // ignore autoplay failures
    });

    return () => {
      audio.pause();
      audio.currentTime = 0;
      if (notificationAudioRef.current === audio) {
        notificationAudioRef.current = null;
      }
    };
  }, [
    globalInfo?.sound,
    globalInfo?.title,
    globalInfo?.status,
    globalInfoSoundDisabled,
  ]);

  useEffect(() => {
    effectiveVolumePercentRef.current = effectiveVolumePercent;
    const volume = effectiveVolumePercent / 100;
    if (warningAudioRef.current) warningAudioRef.current.volume = volume * warningVolumeFactorRef.current;
    if (notificationAudioRef.current)
      notificationAudioRef.current.volume = volume;
  }, [effectiveVolumePercent]);

  useEffect(() => {
    setIsReasonOverlayOpen(false);
  }, [effectiveInfo?.status, effectiveInfo?.title]);

  const visibleNotificationActions = [
    ...(canRetryMedicationChat
      ? [{ label: "Erneut versuchen", onAction: retryMedicationChat }]
      : []),
    ...(actionLabel && actionHandler
      ? [{ label: actionLabel, onAction: actionHandler }]
      : []),
    ...actions,
    ...(isAlarmNotification
      ? [{ label: "Alarm ausschalten", onAction: dismissNotification }]
      : []),
  ];
  const voiceActions = isReasonOverlayOpen
    ? [
        {
          id: "close_reason",
          description: "Schließt die sichtbare Begründung des Hinweises.",
          execute: () => {
            setIsReasonOverlayOpen(false);
            return { message: "Die Begründung wurde geschlossen." };
          },
        },
      ]
    : [
        ...visibleNotificationActions.map((action, index) => {
          const label = voiceActionLabel(
            action.label,
            `Hinweisaktion ${index + 1}`,
          );
          return {
            id: `action_${index + 1}`,
            description: `Führt die sichtbare Hinweisaktion „${label}“ aus. Nur nach einer eindeutigen Bitte ausführen.`,
            execute: async () => {
              await Promise.resolve(action.onAction());
              return { message: `„${label}“ wurde ausgewählt.` };
            },
          };
        }),
        ...(hasReasonOverlay
          ? [
              {
                id: "show_reason",
                description:
                  "Öffnet die sichtbare Begründung beziehungsweise Wahrscheinlichkeit des Hinweises.",
                execute: () => {
                  setIsReasonOverlayOpen(true);
                  return { message: "Die Begründung wurde geöffnet." };
                },
              },
            ]
          : []),
      ];

  useRegisterActiveAppControls(
    {
      id: "notification_dialog",
      label: "Hinweis",
      priority: 900,
      back: () => {
        dismissNotification();
        return { message: "Der Hinweis wurde geschlossen." };
      },
      actions: voiceActions,
      getState: () => ({
        status: notificationStatus || null,
        title: effectiveInfo?.title || null,
        details: details || null,
        actions: visibleNotificationActions.map(({ label }) => label),
        reasonAvailable: hasReasonOverlay,
        reasonOpen: isReasonOverlayOpen,
        ...(isReasonOverlayOpen
          ? {
              reason: reasonText || null,
              probabilityPercent: reasonProbability,
            }
          : {}),
      }),
    },
    isNotificationVisible,
  );

  return (
    <div className={styles.container}>
      <div
        className={`${styles.cameraActiveBadge} ${
          cameraActive ? styles.cameraActiveBadgeVisible : ""
        }`}
        aria-live="polite"
        aria-hidden={!cameraActive}
      >
        <span className={styles.cameraActiveDot} aria-hidden="true" />
        <span>Kamera Aktiv</span>
      </div>
      <div className={classes} data-device-overlay={isNotificationVisible ? "" : undefined}>
        {isNotificationVisible ? (
          <ReturnButton
            onReturn={dismissNotification}
            label={isAlarmNotification ? "Alarm ausschalten" : "Zurück"}
            ariaLabel={isAlarmNotification ? "Alarm ausschalten" : "Zurück – Hinweis schließen"}
          />
        ) : null}
        <div
          className={styles.accessibleAnnouncement}
          role={isUrgentNotification ? "alert" : "status"}
          aria-live={isUrgentNotification ? "assertive" : "polite"}
          aria-atomic="true"
        >
          {isNotificationVisible ? t(chatTitle || "") : ""}
        </div>
        <div className={styles.notificationContent}>
          <div className={styles.smilieIcon} aria-hidden={!notificationHasSmilie}>
            <Smilie
              className={styles.notificationSmilie}
              expression={notificationSmilieExpression}
              color={isIntakeCaution ? "var(--intake-caution-color)" : undefined}
              title={notificationSmilieTitle}
            />
          </div>
          <div className={styles.analyzingIcon} aria-hidden={notificationStatus !== "analyzing"}>
            <AppIcon icon={IconBrain} />
          </div>
          <div className={styles.sceneIcon} aria-hidden={notificationStatus !== "scene"}>
            <AppIcon icon={IconMessageDots} />
          </div>
          <div className={styles.questionChatIcon} aria-hidden={!isChatQuestion || Boolean(voiceChatController.error)}>
            {!isChatQuestion || !voiceChatController.error || isDebugMode ? (
              <MedicationChatStatus
                mode={medicationChatStatus}
                isUserSpeaking={voiceChatController.isSpeaking}
              />
            ) : null}
          </div>

          <div className={styles.idleIcon} aria-hidden={notificationStatus !== "idle"}>
            <AppIcon icon={IconDroplet} />
          </div>

          <div className={styles.text}>
            <div className={styles.textInside}>
              <div>{t(chatTitle || "")}</div>
              {canRetryMedicationChat ? (
                <AccessibleButton
                  className={styles.chatRetryButton}
                  intent="primary"
                  onClick={retryMedicationChat}
                >
                  Erneut versuchen
                </AccessibleButton>
              ) : null}
              {details && !isIntakeNotification ? <pre className={styles.details}>{details}</pre> : null}
              {(hasReasonOverlay ||
                (actionLabel && actionHandler) ||
                actions.length > 0) && (
                <ActionGroup className={styles.buttonRow} ariaLabel="Aktionen">
                  {actionLabel && actionHandler ? (
                    <AccessibleButton
                      type="button"
                      intent="primary"
                      className={styles.actionButton}
                      onClick={() => actionHandler()}
                    >
                      {actionLabel}
                    </AccessibleButton>
                  ) : null}
                  {actions.map((action, index) => (
                    <AccessibleButton
                      key={`${action.label}-${index}`}
                      type="button"
                      intent={action.kind === "secondary" ? "neutral" : "primary"}
                      className={`${styles.actionButton} ${
                        action.kind === "secondary"
                          ? styles.actionButtonSecondary
                          : ""
                      }`}
                      onClick={() => action.onAction()}
                    >
                      {action.label}
                    </AccessibleButton>
                  ))}
                </ActionGroup>
              )}
            </div>
          </div>
        </div>
        {isNotificationVisible && isChatQuestion ? (
          <aside className={styles.chatAiNotice} aria-label="KI-Hinweis">
            {t("Dies ist ein KI-System. Es kann Fehler machen. Bitte prüfe deine Einnahme!")}
          </aside>
        ) : null}
        {isReasonOverlayOpen && hasReasonOverlay ? (
          <div
            id={reasonOverlayId}
            className={styles.reasonOverlay}
            role="dialog"
            data-device-overlay=""
            aria-modal="true"
            aria-labelledby={reasonOverlayTitleId}
            aria-describedby={reasonOverlayDescriptionId}
          >
            <div className={styles.reasonCard}>
              <div id={reasonOverlayTitleId} className={styles.reasonHeader}>
                Begründung
              </div>
              <div id={reasonOverlayDescriptionId}>
                {formattedReasonProbability ? (
                  <div className={styles.reasonProbability}>
                    Wahrscheinlichkeit: {formattedReasonProbability}
                  </div>
                ) : null}
                {reasonText ? (
                  <div className={styles.reasonSentence}>{reasonText}</div>
                ) : null}
              </div>
              <AccessibleButton
                type="button"
                className={styles.actionButton}
                role="back"
                aria-label="DeepAI Begründung schließen"
                onClick={() => setIsReasonOverlayOpen(false)}
              >
                Schließen
              </AccessibleButton>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
