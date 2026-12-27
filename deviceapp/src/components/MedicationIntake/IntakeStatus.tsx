import { AppIcon, ScreenTitle } from "@/components/DeviceUI";
import {
  IconAlertCircle,
  IconCircleCheck,
  IconInfoCircle,
  IconLoader2,
} from "@tabler/icons-react";
import { intakeHomePresentation, type IntakeDisplayState } from "./intakePresentation";
import styles from "./intakeStatus.module.scss";

export default function IntakeStatus({ state, className = "", timeZone }: { state: IntakeDisplayState; className?: string; timeZone?: string }) {
  const copy = intakeHomePresentation(state, timeZone);
  const icon = { info: IconInfoCircle, success: IconCircleCheck, warning: IconAlertCircle, loading: IconLoader2 }[copy.kind];
  return <section className={`${className} ${styles.status}`} aria-label="Status der Medikamenteneinnahme" aria-live="polite" aria-atomic="true">
    <AppIcon className={`${styles.icon} ${styles[copy.kind]}`} icon={icon} spin={copy.kind === "loading"} />
    <ScreenTitle as="h2">{copy.title}</ScreenTitle>
    {copy.source ? <p className={styles.source}>{copy.source}</p> : null}
    {copy.cameraNote ? <p className={styles.source}>{copy.cameraNote}</p> : null}
  </section>;
}
