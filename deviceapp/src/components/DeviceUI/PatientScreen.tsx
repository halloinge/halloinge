import ScreenTitle from "@/components/DeviceUI/ScreenTitle";
import type { ReactNode } from "react";
import ReturnButton from "@/components/MainMenu/ReturnButton";
import styles from "./patientScreen.module.scss";

type PatientScreenProps = {
  ariaLabel: string;
  children: ReactNode;
  title?: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
  onReturn?: () => void;
  returnAriaLabel?: string;
  className?: string;
  contentClassName?: string;
  centered?: boolean;
};

export default function PatientScreen({
  ariaLabel,
  children,
  title,
  eyebrow,
  description,
  icon,
  headerActions,
  footer,
  onReturn,
  returnAriaLabel,
  className,
  contentClassName,
  centered = false,
}: PatientScreenProps) {
  const hasHeader = Boolean(title || eyebrow || description || icon || headerActions);

  return (
    <section
      className={[styles.screen, className].filter(Boolean).join(" ")}
      aria-label={ariaLabel}
    >
      {onReturn ? (
        <ReturnButton onReturn={onReturn} ariaLabel={returnAriaLabel} />
      ) : null}

      {hasHeader ? (
        <header className={styles.header}>
          {icon ? <span className={styles.icon}>{icon}</span> : null}
          <div className={styles.heading}>
            {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
            {title ? <ScreenTitle>{title}</ScreenTitle> : null}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {headerActions ? (
            <div className={styles.headerActions}>{headerActions}</div>
          ) : null}
        </header>
      ) : null}

      <main
        data-return-overlay={onReturn && !hasHeader ? true : undefined}
        className={[styles.content, centered && styles.centered, contentClassName]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </main>

      {footer ? <footer className={styles.footer}>{footer}</footer> : null}
    </section>
  );
}
