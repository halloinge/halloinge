import {
  AccessibleButton,
  Disclosure,
  DisclosureTrigger,
  NativeInput,
  NativeSelect,
} from "@/components/DeviceUI";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import {
  resolveDetectionDeveloperSettings,
  startDetectionDeveloperTest,
  type DetectionDeveloperSettings,
  type FallVerificationMode,
  type DetectionResolution,
} from "@/lib/backgroundDetection";
import styles from "./DetectionDeveloperSettings.module.scss";

type Props = {
  flow: keyof DetectionDeveloperSettings;
};

type SettingsPatch = Partial<
  DetectionDeveloperSettings["medicationIntake"] &
    DetectionDeveloperSettings["fall"]
>;

const resolutions: DetectionResolution[] = [
  "640x480",
  "1280x720",
  "1920x1080",
];

export default function DetectionDeveloperSettings({ flow }: Props) {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const settings = resolveDetectionDeveloperSettings(
    globalSettings?.detectionDeveloperSettings
  );
  const flowSettings = settings[flow];

  const update = (patch: SettingsPatch) => {
    setGlobalSettings((current) => {
      const currentSettings = resolveDetectionDeveloperSettings(
        current?.detectionDeveloperSettings
      );
      return {
        ...current,
        detectionDeveloperSettings: {
          ...currentSettings,
          [flow]: { ...currentSettings[flow], ...patch },
        },
      };
    });
  };

  const isFall = flow === "fall";
  const fallSettings = isFall ? settings.fall : null;

  return (
    <Disclosure className={styles.settings}>
      <DisclosureTrigger>Entwickler</DisclosureTrigger>
      <div className={styles.fields}>
        <label>
          <span>Beobachtungsdauer</span>
          <NativeInput
            type="number"
            min={isFall ? 10 : 1}
            max={isFall ? 600 : 300}
            value={flowSettings.observationDurationSeconds}
            onChange={(event) =>
              update({
                observationDurationSeconds: Number(event.currentTarget.value),
              })
            }
          />
          <small>Sekunden</small>
        </label>

        {isFall ? (
          <>
            <label>
              <span>Beobachtungsabstand</span>
              <NativeInput
                type="number"
                min={1}
                max={60}
                value={fallSettings?.observationIntervalSeconds ?? 1}
                onChange={(event) =>
                  update({
                    observationIntervalSeconds: Number(event.currentTarget.value),
                  })
                }
              />
              <small>Sekunden</small>
            </label>

            <label>
              <span>Sturzerkennung</span>
              <NativeSelect
                value={fallSettings?.verificationMode ?? "yolo_plus_deepai"}
                onChange={(event) =>
                  update({
                    verificationMode: event.currentTarget
                      .value as FallVerificationMode,
                  })
                }
              >
                <option value="yolo_only">Sturz via YOLO erkennen</option>
                <option value="yolo_plus_deepai">
                  Sturz via YOLO + DeepAI erkennen
                </option>
              </NativeSelect>
              <small>DeepAI verursacht Token- und API-Kosten.</small>
            </label>
          </>
        ) : null}

        <label>
          <span>Abtastrate</span>
          <NativeInput
            type="number"
            min={1}
            max={isFall ? 10 : 30}
            value={flowSettings.samplingRateFps}
            onChange={(event) =>
              update({ samplingRateFps: Number(event.currentTarget.value) })
            }
          />
          <small>
            {isFall
              ? "FPS"
              : `${flowSettings.samplingRateFps} FPS Kamera · YOLO jeden 3. Frame (${Math.round(
                  flowSettings.samplingRateFps / 3
                )} FPS)`}
          </small>
        </label>

        <label>
          <span>Auflösung</span>
          <NativeSelect
            value={flowSettings.resolution}
            onChange={(event) =>
              update({ resolution: event.currentTarget.value as DetectionResolution })
            }
          >
            {resolutions.map((resolution) => (
              <option key={resolution} value={resolution}>
                {resolution}
              </option>
            ))}
          </NativeSelect>
        </label>

        <AccessibleButton
          type="button"
          className={styles.testButton}
          onClick={() => startDetectionDeveloperTest(flow)}
        >
          Jetzt Test starten
        </AccessibleButton>
      </div>
    </Disclosure>
  );
}
