import { useDeviceText } from "@/components/DeviceAddress/context";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import {
  IconAlertTriangle,
  IconDots,
  IconLink,
  IconLoader2,
  IconMicrophone,
  IconRotateClockwise,
  IconVolume,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton, ReturnButton, DialogSurface } from "@/components/DeviceUI";
import styles from "./deviceVoiceAssistant.module.scss";

export type DeviceVoiceAssistantStatus =
  | "connecting"
  | "listening"
  | "user-speaking"
  | "thinking"
  | "assistant-speaking"
  | "error";

export interface DeviceVoiceAssistantPanelProps {
  isOpen: boolean;
  isMinimized?: boolean;
  status: DeviceVoiceAssistantStatus;
  userTranscript?: string | null;
  assistantTranscript?: string | null;
  errorMessage?: string | null;
  onClose: () => void;
  onExpand?: () => void;
  onRetry?: () => void;
}

const STATUS_COPY: Record<
  DeviceVoiceAssistantStatus,
  { title: string; description: string }
> = {
  connecting: {
    title: "Verbindung wird hergestellt",
    description: "Einen kleinen Moment bitte.",
  },
  listening: {
    title: "Ich höre zu",
    description: "Sag mir einfach, was ich für dich tun kann.",
  },
  "user-speaking": {
    title: "Ich höre dich",
    description: "Sprich ruhig weiter.",
  },
  thinking: {
    title: "Ich kümmere mich darum",
    description: "Einen kleinen Moment bitte.",
  },
  "assistant-speaking": {
    title: "Ich antworte",
    description: "Du kannst jederzeit wieder sprechen.",
  },
  error: {
    title: "Das hat leider nicht geklappt",
    description: "Versuche es bitte noch einmal.",
  },
};

const STATUS_ICONS: Record<DeviceVoiceAssistantStatus, TablerIcon> = {
  connecting: IconLink,
  listening: IconMicrophone,
  "user-speaking": IconMicrophone,
  thinking: IconDots,
  "assistant-speaking": IconVolume,
  error: IconAlertTriangle,
};

export default function DeviceVoiceAssistantPanel({
  isOpen,
  isMinimized = false,
  status,
  userTranscript,
  assistantTranscript,
  errorMessage,
  onClose,
  onExpand,
  onRetry,
}: DeviceVoiceAssistantPanelProps) {
  const t = useDeviceText();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const hasTranscript = Boolean(
    userTranscript?.trim() || assistantTranscript?.trim(),
  );
  const sourceCopy = STATUS_COPY[status];
  const copy = { title: t(sourceCopy.title), description: t(sourceCopy.description) };
  const statusClass = {
    connecting: styles.connecting,
    listening: styles.listening,
    "user-speaking": styles.userSpeaking,
    thinking: styles.thinking,
    "assistant-speaking": styles.assistantSpeaking,
    error: styles.errorState,
  }[status];

  useEffect(() => {
    if (!isOpen || isMinimized) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    dialog?.showModal();
    const frame = window.requestAnimationFrame(() => dialog?.focus());

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (dialog?.open) dialog.close();
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
  }, [isMinimized, isOpen]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== "Tab" || !dialogRef.current) return;

    const focusableElements = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        "button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])",
      ),
    );

    if (focusableElements.length === 0) {
      event.preventDefault();
      dialogRef.current.focus();
      return;
    }

    const first = focusableElements[0];
    const last = focusableElements[focusableElements.length - 1];
    const activeElement = document.activeElement;

    if (
      event.shiftKey &&
      (activeElement === first || activeElement === dialogRef.current)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!isOpen) return null;

  if (isMinimized) {
    return (
      // A minimized chat must not capture the active screen's four navigation keys.
      <aside
        data-device-skip=""
        onKeyDown={(event) => {
          // A Tab-focused chat button keeps native keyboard activation.
          if (event.key === "Enter") event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        className={`${styles.overlay} ${styles.overlayMinimized} ${statusClass}`}
        aria-label={`Sprachchat: ${copy.title}`}
      >
        <AccessibleButton
          type="button"
          kind="hidden"
          className={styles.compactStatus}
          onClick={onExpand}
          aria-label={`${copy.title}. Sprachchat vergrößern`}
        >
          <span className={styles.compactIcon} aria-hidden="true">
            <AppIcon
              icon={status === "connecting" ? IconLoader2 : STATUS_ICONS[status]}
              spin={status === "connecting"}
            />
          </span>
          <span aria-live="polite">
            <strong>{copy.title}</strong>
            <small>{copy.description}</small>
            <span>Vergrößern</span>
          </span>
        </AccessibleButton>
        <AccessibleButton
          type="button"
          kind="hidden"
          className={styles.compactClose}
          onClick={onClose}
          aria-label="Gespräch beenden"
          title="Gespräch beenden"
        >
          <AppIcon icon={IconX} />
          <span>Gespräch beenden</span>
        </AccessibleButton>
      </aside>
    );
  }

  return (
    <DialogSurface
      ref={dialogRef}
      className={styles.overlay}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <ReturnButton
        onReturn={onClose}
        ariaLabel="Sprachassistent schließen"
      />

      <main
        className={`${styles.content} ${
          hasTranscript ? "" : styles.contentCentered
        }`}
      >
        <section className={`${styles.statusArea} ${statusClass}`}>
          <div className={styles.statusVisual} aria-hidden="true">
            <span className={styles.outerRing} />
            <span className={styles.innerRing} />
            <span className={styles.iconDisc}>
              <AppIcon
                className={styles.statusIcon}
                icon={status === "connecting" ? IconLoader2 : STATUS_ICONS[status]}
                spin={status === "connecting"}
              />
            </span>
          </div>

          <div className={styles.waveform} aria-hidden="true">
            {Array.from({ length: 7 }, (_, index) => (
              <span key={index} />
            ))}
          </div>

          <div
            className={styles.statusCopy}
            role={status === "error" ? "alert" : "status"}
            aria-live={status === "error" ? "assertive" : "polite"}
            aria-atomic="true"
          >
            <h2 id={titleId}>{copy.title}</h2>
            <p id={descriptionId}>
              {status === "error" && errorMessage
                ? t(errorMessage)
                : copy.description}
            </p>
          </div>

          {status === "error" && onRetry ? (
            <AccessibleButton
              type="button"
              intent="primary"
              className={styles.retryButton}
              onClick={onRetry}
              icon={<AppIcon icon={IconRotateClockwise} />}
              iconReverse
            >
              Noch einmal versuchen
            </AccessibleButton>
          ) : null}
        </section>

        {hasTranscript ? (
          <section
            className={styles.transcript}
            aria-label="Letzte Gesprächsbeiträge"
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {userTranscript?.trim() ? (
              <article className={`${styles.message} ${styles.userMessage}`}>
                <p className={styles.messageLabel}>{t("Du")}</p>
                <p className={styles.messageText}>{userTranscript}</p>
              </article>
            ) : null}

            {assistantTranscript?.trim() ? (
              <article
                className={`${styles.message} ${styles.assistantMessage}`}
              >
                <p className={styles.messageLabel}>Sprachassistent</p>
                <p className={styles.messageText}>{assistantTranscript}</p>
              </article>
            ) : null}
          </section>
        ) : null}
      </main>
    </DialogSurface>
  );
}
