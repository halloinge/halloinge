import StatusIndicator from "../DeviceUI/StatusIndicator";
import styles from "./volumeFeedbackOverlay.module.scss";

export default function VolumeFeedbackOverlay({
  percent,
  error,
}: {
  percent: number | null;
  error?: string | null;
}) {
  if (error) return <StatusIndicator kind="error" announce>{error}</StatusIndicator>;
  if (percent === null) return null;

  return (
    <div
      className={styles.overlay}
      role="status"
      aria-live="polite"
      aria-label={`Lautstärke ${percent} Prozent`}
    >
      <span>Lautstärke</span>
      <strong>{percent}%</strong>
    </div>
  );
}
