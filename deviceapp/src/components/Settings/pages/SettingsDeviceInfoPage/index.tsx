import { AppIcon, Anchor } from "@/components/DeviceUI";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  IconBox,
  IconCircleCheck,
  IconClock,
  IconPills,
  IconUser,
} from "@tabler/icons-react";
import { useGlobal } from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";

export default function SettingsDeviceInfoPage() {
  const { timeZone } = useAppTimeZone();
  const {
    profile,
    displayName,
    roles,
    patientId,
    patientNameFromDevice,
    anaboxSmartLastIntake,
    todayEntries,
    devices,
  } = useGlobal();
  const canLogout = Boolean(profile);

  return (
    <SettingsPagePanel
      headingId="device-info-heading"
      eyebrow="Geräte & Nutzer"
      title="Geräte & Nutzer"
    >
      <div className={styles.infoBlock}>
        <div className={styles.userRow}>
          {profile?.picture ? (
            <img
              src={profile.picture as string}
              alt={displayName}
              className={styles.avatar}
            />
          ) : (
            <div className={styles.avatarPlaceholder}>
              <AppIcon icon={IconUser} className={styles.icon} />
            </div>
          )}
          <div className={styles.userText}>
            <strong>
              {displayName}
              {canLogout ? (
                <Anchor href="/auth/logout" className={styles.logoutButton}>
                  Logout
                </Anchor>
              ) : null}
            </strong>
            {profile?.email ? <span>{profile.email as string}</span> : null}
            {roles.length ? <small>Rollen: {roles.join(", ")}</small> : null}
          </div>
        </div>
      </div>

      <div className={styles.infoRow}>
        <AppIcon icon={IconUser} className={styles.icon} />
        <span className={styles.label}>ID:</span>
        <span className={styles.value}>{patientId?.slice(-8) || "N/A"}</span>
      </div>

      {patientNameFromDevice ? (
        <div className={styles.infoRow}>
          <AppIcon icon={IconUser} className={styles.icon} />
          <span className={styles.label}>Patient:</span>
          <span className={styles.value}>{patientNameFromDevice}</span>
        </div>
      ) : null}

      {anaboxSmartLastIntake ? (
        <div className={styles.infoRow}>
          <AppIcon icon={IconPills} className={styles.icon} />
          <span className={styles.label}>Intake:</span>
          <span className={styles.value}>{anaboxSmartLastIntake}</span>
        </div>
      ) : null}

      {todayEntries.length > 0 ? (
        <div className={styles.infoRow}>
          <AppIcon icon={IconClock} className={styles.icon} />
          <span className={styles.label}>Today ({todayEntries.length}):</span>
          <div className={styles.entryList}>
            {todayEntries.map((entry, index) => {
              const medicationName =
                entry.localMedicationData?.meta?.name || "Med";
              const medicationShort =
                medicationName.length > 10
                  ? medicationName.slice(0, 8)
                  : medicationName;
              const time = entry.date
                ? new Date(entry.date).toLocaleTimeString("de-DE", {
                    timeZone,
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "";
              const taken = entry.intake?.time ? (
                <AppIcon icon={IconCircleCheck} className={styles.checkmark} />
              ) : (
                "-"
              );

              return (
                <span key={index} className={styles.entryItem}>
                  {time} {medicationShort} {entry.amount}
                  {entry.unit} {taken}
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      {devices.length > 0 ? (
        <div className={styles.infoRow}>
          <AppIcon icon={IconBox} className={styles.icon} />
          <span className={styles.label}>Devices:</span>
          <div className={styles.deviceList}>
            {devices.map((device, index) => (
              <span key={index} className={styles.deviceItem}>
                {device.meta?.name || device.deviceId || "Device"}
                {device.kind ? (
                  <span className={styles.kind}>
                    {device.kind.split("-").pop()}
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        </div>
      ) : patientId ? (
        <div className={styles.infoRow}>
          <AppIcon icon={IconBox} className={styles.icon} />
          <span className={styles.label}>Devices:</span>
          <span className={styles.loading}>Loading...</span>
        </div>
      ) : null}
    </SettingsPagePanel>
  );
}
