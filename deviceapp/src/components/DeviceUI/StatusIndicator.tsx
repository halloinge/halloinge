import {
  IconAlertCircle,
  IconCircleCheck,
  IconCircleFilled,
  IconInfoCircle,
  IconLoader2,
} from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import type { ReactNode } from "react";
import styles from "./statusIndicator.module.scss";

export type StatusIndicatorKind =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "error"
  | "loading";

type StatusIndicatorProps = {
  kind?: StatusIndicatorKind;
  children: ReactNode;
  announce?: boolean;
  className?: string;
};

const statusIcon = {
  neutral: IconCircleFilled,
  info: IconInfoCircle,
  success: IconCircleCheck,
  warning: IconAlertCircle,
  error: IconAlertCircle,
  loading: IconLoader2,
};

export default function StatusIndicator({
  kind = "neutral",
  children,
  announce = false,
  className,
}: StatusIndicatorProps) {
  return (
    <span
      className={[styles.status, styles[kind], className]
        .filter(Boolean)
        .join(" ")}
      role={announce ? (kind === "error" ? "alert" : "status") : undefined}
      aria-live={announce ? (kind === "error" ? "assertive" : "polite") : undefined}
    >
      <AppIcon icon={statusIcon[kind]} spin={kind === "loading"} />
      <span>{children}</span>
    </span>
  );
}
