import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconAlertTriangle, IconCheck, IconSmartHome } from "@tabler/icons-react";
import {
  executeHomeAssistantAction,
  loadHomeAssistantSnapshot,
  type HomeAssistantEntity,
  type HomeAssistantSnapshot,
} from "@/lib/homeAssistant";
import { AppIcon, AccessibleButton, ActionGroup } from "@/components/DeviceUI";
import { useDeviceControl } from "../DeviceControl";
import { useGlobal } from "../Wrapper/GlobalProvider";
import styles from "./homeAssistantAlerts.module.scss";

const ALERT_REFRESH_MS = 10_000;

type HomeAssistantAlertsProps = {
  onVisible?: (visible: boolean) => void;
  suspended: boolean;
  homeAssistantOpen: boolean;
  onOpenHomeAssistant: () => void;
};

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError",
  );
}

function alertEntities(
  snapshot: HomeAssistantSnapshot | null,
  state: "on" | "off",
): HomeAssistantEntity[] {
  return (
    snapshot?.entities.filter(
      (entity) => entity.domain === "alert" && entity.state === state,
    ) || []
  );
}

export default function HomeAssistantAlerts({
  onVisible,
  suspended,
  homeAssistantOpen,
  onOpenHomeAssistant,
}: HomeAssistantAlertsProps) {
  const t = useDeviceText();
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const { globalSettings } = useGlobal();
  const [snapshot, setSnapshot] = useState<HomeAssistantSnapshot | null>(null);
  const [error, setError] = useState("");
  const [pendingEntityId, setPendingEntityId] = useState<string | null>(null);
  const acknowledgeButtonRef = useRef<HTMLButtonElement>(null);
  const announcedAlertRef = useRef("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await loadHomeAssistantSnapshot(signal);
      setSnapshot(next);
      setError("");
      return next;
    } catch (refreshError) {
      if (isAbortError(refreshError)) return null;
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : "Home Assistant ist derzeit nicht erreichbar.",
      );
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const interval = window.setInterval(
      () => void refresh(controller.signal),
      ALERT_REFRESH_MS,
    );
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refresh]);

  const activeAlerts = useMemo(() => alertEntities(snapshot, "on"), [snapshot]);
  const acknowledgedAlerts = useMemo(
    () => alertEntities(snapshot, "off"),
    [snapshot],
  );
  const visibleAlert = activeAlerts[0] || null;
  const visibleAlertId = visibleAlert?.id || "";
  useEffect(() => onVisible?.(Boolean(visibleAlertId) && !suspended), [onVisible, visibleAlertId, suspended]);

  useEffect(() => {
    if (!visibleAlertId || suspended) return;
    acknowledgeButtonRef.current?.focus();
  }, [suspended, visibleAlertId]);

  useEffect(() => {
    if (!visibleAlert) {
      announcedAlertRef.current = "";
      return;
    }
    if (suspended) return;
    if (announcedAlertRef.current === visibleAlert.id) return;
    announcedAlertRef.current = visibleAlert.id;
    if (globalSettings?.globalInfoSoundDisabled) return;

    const audio = new Audio("/alarmclock.mp3");
    audio.volume = effectiveVolumePercent / 100;
    void audio.play().catch(() => {
      // The visual warning stays available if browser autoplay is blocked.
    });
    return () => {
      audio.pause();
      audio.currentTime = 0;
    };
  }, [
    effectiveVolumePercent,
    globalSettings?.globalInfoSoundDisabled,
    suspended,
    visibleAlert,
  ]);

  const acknowledge = async () => {
    if (!visibleAlert || pendingEntityId) return;
    setPendingEntityId(visibleAlert.id);
    setError("");
    try {
      await executeHomeAssistantAction(visibleAlert.id, "acknowledge");
      await refresh();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Die Warnung konnte nicht bestätigt werden.",
      );
    } finally {
      setPendingEntityId(null);
    }
  };

  if (!snapshot?.configured || suspended) return null;

  if (visibleAlert && homeAssistantOpen) {
    return (
      <div
        className={`${styles.acknowledgedBanner} ${styles.activeBanner}`}
        role="alert"
      >
        <AppIcon icon={IconAlertTriangle} />
        <span>
          <strong>{visibleAlert.name}</strong>
          Warnung aktiv – bitte prüfen
        </span>
        <AppIcon icon={IconSmartHome} />
      </div>
    );
  }

  if (!visibleAlert) {
    const acknowledgedAlert = acknowledgedAlerts[0];
    if (!acknowledgedAlert) return null;
    return (
      <AccessibleButton
        type="button"
        kind="hidden"
        className={styles.acknowledgedBanner}
        onClick={onOpenHomeAssistant}
        aria-label={`${acknowledgedAlert.name}: bestätigt, Problem weiterhin aktiv. Zuhause öffnen.`}
      >
        <AppIcon icon={IconCheck} />
        <span>
          <strong>{acknowledgedAlert.name}</strong>
          Bestätigt – Problem weiterhin aktiv
        </span>
        <AppIcon icon={IconSmartHome} />
      </AccessibleButton>
    );
  }

  return (
    <div className={styles.backdrop}>
      <section
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="home-assistant-alert-title"
        aria-describedby="home-assistant-alert-description"
      >
        <div className={styles.icon} aria-hidden="true">
          <AppIcon icon={IconAlertTriangle} />
        </div>

        <div className={styles.copy}>
          <p className={styles.eyebrow}>{t("Warnung aus deinem Zuhause")}</p>
          <h1 id="home-assistant-alert-title">{visibleAlert.name}</h1>
          <p id="home-assistant-alert-description">
            {visibleAlert.detail || t("Prüfe bitte die Situation.")}
          </p>
          <small>
            Home Assistant
            {activeAlerts.length > 1
              ? ` · ${activeAlerts.length} aktive Warnungen`
              : " · 1 aktive Warnung"}
          </small>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <ActionGroup className={styles.actions} ariaLabel="Warnung bearbeiten">
          <AccessibleButton
            ref={acknowledgeButtonRef}
            type="button"
            intent="confirm"
            busy={pendingEntityId === visibleAlert.id}
            busyLabel="Wird bestätigt …"
            disabled={
              pendingEntityId !== null && pendingEntityId !== visibleAlert.id
            }
            onClick={() => void acknowledge()}
          >
            Warnung bestätigen
          </AccessibleButton>
          <AccessibleButton
            type="button"
            onClick={onOpenHomeAssistant}
          >
            Zuhause öffnen
          </AccessibleButton>
        </ActionGroup>
      </section>
    </div>
  );
}
