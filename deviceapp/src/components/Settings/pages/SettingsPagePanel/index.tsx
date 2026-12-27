import { ReactNode } from "react";
import styles from "./panel.module.scss";

type SettingsPagePanelProps = {
  headingId: string;
  eyebrow: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
};

export default function SettingsPagePanel({
  headingId,
  eyebrow,
  title,
  actions,
  children,
}: SettingsPagePanelProps) {
  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <div className={styles.panelHeader}>
        <div>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1 id={headingId}>{title}</h1>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>

      {children}
    </section>
  );
}
