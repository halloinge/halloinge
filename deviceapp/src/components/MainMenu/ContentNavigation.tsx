import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton } from "@/components/AccessibleButton";
import { useExternalControllerEnabled } from "@/lib/useExternalControllerEnabled";
import { DeviceShortcuts } from "../DeviceUI/DeviceShortcuts";
import styles from "./contentNavigation.module.scss";

const NAVIGATION_LOCK_MS = 220;

type ContentNavigationProps = {
  ariaLabel: string;
  previousLabel?: string;
  nextLabel?: string;
  lastLabel?: string;
  onPrevious: () => void;
  onNext: () => void;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  previousAriaLabel?: string;
  nextAriaLabel?: string;
  status: ReactNode;
  statusTitle?: string;
  statusAriaLabel?: string;
  controllerEnabled?: boolean;
  selectNext?: boolean;
  /** Keep touch navigation available unless a screen explicitly opts into controller-only controls. */
  alwaysVisible?: boolean;
};

export default function ContentNavigation({
  ariaLabel,
  previousLabel = "Zurück",
  nextLabel = "Weiter",
  lastLabel,
  onPrevious,
  onNext,
  previousDisabled = false,
  nextDisabled = false,
  previousAriaLabel,
  nextAriaLabel,
  status,
  statusTitle,
  statusAriaLabel,
  controllerEnabled = true,
  selectNext = false,
  alwaysVisible = true,
}: ContentNavigationProps) {
  const externalControllerEnabled = useExternalControllerEnabled();
  const interactionLockedRef = useRef(false);
  const unlockTimerRef = useRef<number | null>(null);

  const runNavigation = useCallback((action: () => void) => {
    if (interactionLockedRef.current) return;
    interactionLockedRef.current = true;
    try {
      action();
    } finally {
      unlockTimerRef.current = window.setTimeout(() => {
        interactionLockedRef.current = false;
        unlockTimerRef.current = null;
      }, NAVIGATION_LOCK_MS);
    }
  }, []);

  useEffect(
    () => () => {
      if (unlockTimerRef.current !== null) {
        window.clearTimeout(unlockTimerRef.current);
      }
    },
    [],
  );

  if (!alwaysVisible && !externalControllerEnabled) return null;

  return (
    <div className={styles.navigationSlot}>
      {selectNext && controllerEnabled && (
        <DeviceShortcuts enter={nextDisabled ? undefined : () => runNavigation(onNext)} />
      )}
      <nav data-slot="bottom-bar" className={styles.navigation} aria-label={ariaLabel}>
        <AccessibleButton
          disabled={previousDisabled}
          type="button"
          className={`${styles.button} ${styles.previousButton}`}
          onClick={() => runNavigation(onPrevious)}
          role={controllerEnabled ? "previous" : undefined}
          aria-label={
            previousAriaLabel ||
            (previousLabel === "Zurück" ? "Zurück blättern" : previousLabel)
          }
          icon={<AppIcon icon={IconChevronLeft} />}
          iconReverse
        >
          {previousLabel}
        </AccessibleButton>

        <div
          className={styles.status}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label={statusAriaLabel}
        >
          {statusTitle ? (
            <strong className={styles.statusTitle} title={statusTitle}>
              {statusTitle}
            </strong>
          ) : null}
          {status}
        </div>

        <AccessibleButton
          disabled={nextDisabled}
          aria-description={nextDisabled ? lastLabel : undefined}
          type="button"
          className={`${styles.button} ${styles.nextButton}`}
          onClick={() => runNavigation(onNext)}
          role={controllerEnabled ? "next" : undefined}
          aria-label={nextAriaLabel || nextLabel}
          icon={<AppIcon icon={IconChevronRight} />}
        >
          {nextLabel}
        </AccessibleButton>
      </nav>
    </div>
  );
}
