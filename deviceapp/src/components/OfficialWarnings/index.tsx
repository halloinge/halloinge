import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
  IconShieldHalf,
} from "@tabler/icons-react";
import type { DeviceOfficialWarning } from "@/lib/devicePairing";
import { AppIcon, AccessibleButton, DeviceShortcuts } from "@/components/DeviceUI";
import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import {
  useGetDeviceSettingsQuery,
  useGetOfficialWarningsQuery,
} from "@/store/deviceSettingsApi";
import styles from "./officialWarnings.module.scss";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";

const ACKNOWLEDGED_STORAGE_KEY = "avatarmediki.officialWarnings.acknowledged.v1";
const WARNING_REFRESH_MS = 60_000;
const EMPTY_WARNINGS: DeviceOfficialWarning[] = [];

function warningKey(warning: DeviceOfficialWarning): string {
  return `${warning.id}:${warning.sentAt}`;
}

function readAcknowledgedWarnings(): Set<string> {
  try {
    const value = JSON.parse(
      window.localStorage.getItem(ACKNOWLEDGED_STORAGE_KEY) || "[]",
    );
    return new Set(
      Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function saveAcknowledgedWarnings(keys: Set<string>): void {
  try {
    window.localStorage.setItem(
      ACKNOWLEDGED_STORAGE_KEY,
      JSON.stringify([...keys].slice(-100)),
    );
  } catch {
    // The warning remains dismissible for this render even without storage.
  }
}

function severityLabel(warning: DeviceOfficialWarning): string {
  if (warning.messageType === "Cancel") return "Amtliche Entwarnung";
  if (warning.severity === "Extreme") return "Extreme Gefahr";
  if (warning.severity === "Severe") return "Schwere Gefahr";
  if (warning.severity === "Moderate") return "Gefahr";
  return "Amtlicher Hinweis";
}

function warningClass(warning: DeviceOfficialWarning): string {
  if (warning.messageType === "Cancel") return styles.cancellation;
  if (warning.severity === "Extreme") return styles.extreme;
  if (warning.severity === "Severe") return styles.severe;
  if (warning.severity === "Moderate") return styles.moderate;
  return styles.minor;
}

function warningIcon(warning: DeviceOfficialWarning) {
  if (warning.messageType === "Cancel") return IconCheck;
  if (warning.severity === "Minor") return IconInfoCircle;
  return warning.severity === "Moderate"
    ? IconAlertTriangle
    : IconShieldHalf;
}

function formattedSentAt(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function OfficialWarnings({ onVisible }: { onVisible?: (visible: boolean) => void }) {
  const { timeZone } = useAppTimeZone();
  const { data: settings } = useGetDeviceSettingsQuery();
  const enabled = settings?.officialWarnings?.enabled === true;
  const warningSettingsKey = settings?.officialWarnings
    ? `${settings.officialWarnings.districtKey || ""}:${settings.officialWarnings.minimumSeverity}`
    : undefined;
  const { data } = useGetOfficialWarningsQuery(
    warningSettingsKey,
    {
      skip: !enabled,
      pollingInterval: WARNING_REFRESH_MS,
      refetchOnFocus: true,
      refetchOnMountOrArgChange: true,
      refetchOnReconnect: true,
    },
  );
  const [acknowledged, setAcknowledged] = useState(readAcknowledgedWarnings);
  const [manuallyOpened, setManuallyOpened] = useState(false);
  const acknowledgeButtonRef = useRef<HTMLButtonElement>(null);
  const warnings = enabled && data?.enabled ? data.warnings : EMPTY_WARNINGS;
  const pendingWarnings = useMemo(
    () => warnings.filter((warning) => !acknowledged.has(warningKey(warning))),
    [acknowledged, warnings],
  );
  const visibleWarning = pendingWarnings[0] || (manuallyOpened ? warnings[0] : null);
  const visibleWarningId = visibleWarning?.id;
  useEffect(() => onVisible?.(Boolean(visibleWarningId)), [onVisible, visibleWarningId]);
  const visibleWarningSentAt = visibleWarning?.sentAt;
  const pages = useReadingPages<HTMLDivElement>(visibleWarning ? warningKey(visibleWarning) : "");

  const acknowledge = useCallback(() => {
    if (!visibleWarning) return;
    setAcknowledged((current) => {
      const next = new Set(current);
      next.add(warningKey(visibleWarning));
      saveAcknowledgedWarnings(next);
      return next;
    });
    setManuallyOpened(false);
  }, [visibleWarning]);

  useRegisterActiveAppControls(
    {
      id: "official_warning",
      label: visibleWarning ? severityLabel(visibleWarning) : "Amtliche Warnungen",
      priority: 1_000,
      actions: visibleWarning
        ? [
            {
              id: "acknowledge",
              description:
                "Bestätigt die sichtbare amtliche Warnung mit „Verstanden“. Nur bei einer ausdrücklichen Bestätigung ausführen.",
              execute: () => {
                acknowledge();
                return { message: "Die amtliche Warnung wurde bestätigt." };
              },
            },
          ]
        : [
            {
              id: "reopen",
              description: "Öffnet die amtlichen Warnungen erneut.",
              execute: () => {
                setManuallyOpened(true);
                return { message: "Die amtlichen Warnungen wurden geöffnet." };
              },
            },
          ],
      getState: () =>
        visibleWarning
          ? {
              severity: severityLabel(visibleWarning),
              headline: visibleWarning.headline,
              instruction: visibleWarning.instruction || null,
              description: visibleWarning.description || null,
              area: visibleWarning.area || data?.locationName || null,
              sentAt: visibleWarning.sentAt,
              remainingWarnings: pendingWarnings.length,
            }
          : {
              warningCount: warnings.length,
              visible: false,
            },
    },
    enabled && warnings.length > 0,
  );

  useEffect(() => {
    if (!visibleWarningId) return;
    acknowledgeButtonRef.current?.focus();
  }, [visibleWarningId, visibleWarningSentAt]);

  useEffect(() => {
    if (!warnings.length) setManuallyOpened(false);
  }, [warnings.length]);

  if (!enabled || !warnings.length) return null;

  if (!visibleWarning) {
    return (
      <AccessibleButton
        type="button"
        kind="hidden"
        className={styles.reopenButton}
        onClick={() => setManuallyOpened(true)}
        aria-label={`${warnings.length} amtliche ${
          warnings.length === 1 ? "Warnung" : "Warnungen"
        } erneut öffnen`}
      >
        <AppIcon icon={IconAlertTriangle} />
        <span>
          {warnings.length} amtliche {warnings.length === 1 ? "Warnung" : "Warnungen"}
        </span>
      </AccessibleButton>
    );
  }

  return (
    <div className={`${styles.backdrop} ${warningClass(visibleWarning)}`}>
      <section
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="official-warning-title"
        aria-describedby="official-warning-description"
      >
        <DeviceShortcuts previous={pages.previous} next={pages.next} />
        <div ref={pages.ref} className={styles.readingArea}>
          <header className={styles.header}>
            <span className={styles.icon}>
              <AppIcon icon={warningIcon(visibleWarning)} />
            </span>
            <div>
              <p className={styles.eyebrow}>{severityLabel(visibleWarning)}</p>
              <h1 id="official-warning-title">{visibleWarning.headline}</h1>
            </div>
          </header>

          <div className={styles.content} id="official-warning-description">
            {visibleWarning.instruction ? (
              <section className={styles.instructions}>
                <h2>Was jetzt wichtig ist</h2>
                <p>{visibleWarning.instruction}</p>
              </section>
            ) : null}
            {visibleWarning.description ? (
              <section className={styles.description}>
                <h2>Weitere Informationen</h2>
                <p>{visibleWarning.description}</p>
              </section>
            ) : null}
          </div>
        </div>
        <footer className={styles.footer}>
          <div className={styles.meta}>
            {pages.total > 1 && (
              <strong role="status">← Abschnitt {pages.page} von {pages.total} →</strong>
            )}
            <strong>{visibleWarning.area || data?.locationName}</strong>
            <span>
              {formattedSentAt(visibleWarning.sentAt, timeZone)} · {data?.source}
            </span>
            {visibleWarning.sender ? <span>{visibleWarning.sender}</span> : null}
          </div>
          <AccessibleButton
            ref={acknowledgeButtonRef}
            role="enter"
            type="button"
            intent="confirm"
            className={styles.acknowledgeButton}
            onClick={acknowledge}
          >
            Verstanden
            {pendingWarnings.length > 1 ? ` · noch ${pendingWarnings.length - 1}` : ""}
          </AccessibleButton>
        </footer>
      </section>
    </div>
  );
}
