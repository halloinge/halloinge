import { NativeInput } from "@/components/DeviceUI";
import { useGlobal } from "../../Wrapper/GlobalProvider";
import { resolveDetectionDeveloperSettings } from "../../../lib/backgroundDetection";
import styles from "./intakeTrackingSettings.module.scss";

export default function IntakeTrackingSettings() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const settings = resolveDetectionDeveloperSettings(
    globalSettings?.detectionDeveloperSettings,
  ).medicationIntake;

  const update = (
    patch: Partial<Pick<typeof settings, "trackingEnabled">>,
  ) => {
    setGlobalSettings((current) => {
      const resolved = resolveDetectionDeveloperSettings(
        current?.detectionDeveloperSettings,
      );
      return {
        ...current,
        detectionDeveloperSettings: {
          ...resolved,
          medicationIntake: {
            ...resolved.medicationIntake,
            ...patch,
          },
        },
      };
    });
  };

  return (
    <section className={styles.settings} aria-labelledby="intake-tracking-title">
      <div className={styles.heading}>
        <div>
          <h3 id="intake-tracking-title">Personenauswahl</h3>
          <p>
            Verfolgt Personen über die gesamte Aufnahme und bindet die
            Einnahme-Evidenz an dieselbe Person.
          </p>
        </div>
        <label className={styles.toggle}>
          <NativeInput
            type="checkbox"
            checked={settings.trackingEnabled}
            onChange={(event) =>
              update({ trackingEnabled: event.currentTarget.checked })
            }
          />
          <span>Tracking verwenden</span>
        </label>
      </div>

      <p className={styles.mode}>
        {settings.trackingEnabled
          ? "Neue Erkennung: vollständige Personenspuren werden verglichen."
          : "Alte Erkennung: pro Frame wird die größte Person verwendet."}
      </p>
    </section>
  );
}
