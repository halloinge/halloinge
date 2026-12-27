import { AppIcon, SwitchRow, Button } from "@/components/DeviceUI";
import {
  IconBell,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconEyeOff,
} from "@tabler/icons-react";
import {
  getNotificationDebugVariant,
  NOTIFICATION_DEBUG_VARIANTS,
  type NotificationDebugVariantId,
} from "../../../Notifications/notificationDebugVariants";
import { useGlobal } from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";

export default function SettingsNotificationsPage() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const globalInfoSoundDisabled = Boolean(
    globalSettings?.globalInfoSoundDisabled,
  );
  const debugEnabled = Boolean(globalSettings?.notificationDebugEnabled);
  const selectedVariant = getNotificationDebugVariant(
    globalSettings?.notificationDebugVariant,
  );
  const selectedIndex = NOTIFICATION_DEBUG_VARIANTS.findIndex(
    (variant) => variant.id === selectedVariant.id,
  );

  const setDebugEnabled = (enabled: boolean) => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      notificationDebugEnabled: enabled,
      notificationDebugVariant:
        currentSettings?.notificationDebugVariant ?? selectedVariant.id,
    }));
  };

  const setGlobalInfoSoundDisabled = (disabled: boolean) => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      globalInfoSoundDisabled: disabled,
    }));
  };

  const selectVariant = (variantId: NotificationDebugVariantId) => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      notificationDebugEnabled: true,
      notificationDebugVariant: variantId,
    }));
  };

  const moveVariant = (direction: -1 | 1) => {
    const nextIndex =
      (selectedIndex + direction + NOTIFICATION_DEBUG_VARIANTS.length) %
      NOTIFICATION_DEBUG_VARIANTS.length;
    selectVariant(NOTIFICATION_DEBUG_VARIANTS[nextIndex].id);
  };

  return (
    <SettingsPagePanel
      headingId="notifications-heading"
      eyebrow="Notifications"
      title="Notification UX Preview"
    >
      <div className={styles.content}>
        <SwitchRow
            label="GlobalInfo Sound deaktivieren"
            description="Verhindert das Abspielen von globalInfo.sound."
            checked={globalInfoSoundDisabled}
            onChange={setGlobalInfoSoundDisabled}
          />

        <SwitchRow
            label="Debug Preview"
            description="Ueberschreibt die Notification-Anzeige mit einer festen Variante."
            checked={debugEnabled}
            onChange={setDebugEnabled}
          />

        <div className={styles.previewControls}>
          <div className={styles.currentVariant}>
            <AppIcon icon={debugEnabled ? IconCircleCheck : IconEyeOff} />
            <span>
              <strong>{selectedVariant.label}</strong>
              <small>{debugEnabled ? "Preview aktiv" : "Preview aus"}</small>
            </span>
          </div>

          <div className={styles.stepControls}>
            <Button
              type="button"
              kind="secondary"
              onClick={() => moveVariant(-1)}
              icon={<AppIcon icon={IconChevronLeft} />}
            >
              Zurueck
            </Button>
            <Button
              type="button"
              kind="secondary"
              onClick={() => moveVariant(1)}
              icon={<AppIcon icon={IconChevronRight} />}
            >
              Weiter
            </Button>
          </div>
        </div>

        <div className={styles.variantGrid} aria-label="Notification Varianten">
          {NOTIFICATION_DEBUG_VARIANTS.map((variant) => {
            const isSelected = variant.id === selectedVariant.id;
            return (
              <Button kind="secondary"
                type="button"
                key={variant.id}
                className={`${styles.variantButton} ${
                  isSelected ? styles.variantButtonActive : ""
                }`}
                onClick={() => selectVariant(variant.id)}
                aria-pressed={debugEnabled && isSelected}
              >
                <AppIcon icon={IconBell} />
                <span>{variant.label}</span>
              </Button>
            );
          })}
        </div>
      </div>
    </SettingsPagePanel>
  );
}
