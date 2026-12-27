import type { MedicationChatStatusMode } from "./medicationChatState";
import styles from "./medicationChatStatus.module.scss";

type MedicationChatStatusProps = {
  mode: MedicationChatStatusMode;
  isUserSpeaking?: boolean;
};

const MODE_LABELS: Record<MedicationChatStatusMode, string> = {
  ready: "Bereit",
  talking: "Gerät spricht",
  listening: "Gerät hört zu",
  waiting: "Antwort wird vorbereitet",
  done: "Gespräch abgeschlossen",
};

export default function MedicationChatStatus({
  mode,
  isUserSpeaking = false,
}: MedicationChatStatusProps) {
  const rootClassName = `${styles.root} ${styles[mode]} ${
    isUserSpeaking ? styles.userSpeaking : ""
  }`;

  return (
    <div
      className={rootClassName}
      role="img"
      aria-label={MODE_LABELS[mode]}
      data-state={mode}
    >
      <div className={styles.orb} aria-hidden="true">
        <span className={styles.centerDot} />
        <div className={styles.dots}>
          <span />
          <span />
          <span />
        </div>
        <span className={styles.checkMark} />
      </div>
    </div>
  );
}
