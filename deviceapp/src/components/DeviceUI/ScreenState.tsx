import { useDeviceText } from "@/components/DeviceAddress/context";
import ScreenTitle from "@/components/DeviceUI/ScreenTitle";
import {
  IconAlertCircle,
  IconCircleCheck,
  IconInbox,
  IconInfoCircle,
  IconLoader2,
  IconPlugOff,
} from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import type { ReactNode } from "react";
import styles from "./screenState.module.scss";

export type ScreenStateKind =
  | "loading"
  | "empty"
  | "info"
  | "offline"
  | "error"
  | "success";

type ScreenStateProps = {
  kind: ScreenStateKind;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  headingLevel?: 1 | 2;
  className?: string;
  compact?: boolean;
};

const iconByKind = {
  loading: IconLoader2,
  empty: IconInbox,
  error: IconAlertCircle,
  info: IconInfoCircle,
  offline: IconPlugOff,
  success: IconCircleCheck,
} as const;

export default function ScreenState({
  kind,
  title,
  description,
  action,
  icon,
  headingLevel = 2,
  compact = false,
  className,
}: ScreenStateProps) {
  const t = useDeviceText();

  return (
    <section
      className={[styles.state, styles[kind], compact && styles.compact, className]
        .filter(Boolean)
        .join(" ")}
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "error" ? "assertive" : "polite"}
      aria-busy={kind === "loading" || undefined}
    >
      <span className={styles.icon}>
        {icon || <AppIcon icon={iconByKind[kind]} spin={kind === "loading"} />}
      </span>
      <ScreenTitle as={headingLevel === 1 ? "h1" : "h2"} className={compact ? "text-xl" : undefined}>
        {typeof title === "string" ? t(title) : title}
      </ScreenTitle>
      {description ? <div className={styles.description}>{typeof description === "string" ? t(description) : description}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </section>
  );
}
