import type { ReactNode } from "react";
import ScreenTitle from "./ScreenTitle";
import styles from "./selectableCard.module.scss";

// The page already owns its upper-left ReturnButton and ChoiceNavigation.
// Only the card grid can scroll, keeping both actions and the title in view.
export function ChoicePanel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section data-slot="choice-panel" className={styles.panel} aria-label={title}>
      <header>
        <ScreenTitle>{title}</ScreenTitle>
        {hint}
      </header>
      {children}
    </section>
  );
}
