import { useCallback } from "react";
import { AccessibleButton } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import DetectionDeveloperSettings from "./DetectionDeveloperSettings";
import styles from "./Sturzerkennung.module.scss";

export default function Sturzerkennung() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const enabled = globalSettings?.fallDetectionEnabled === true;

  const toggle = useCallback(() => {
    setGlobalSettings((current) => {
      const currentlyEnabled = current?.fallDetectionEnabled === true;
      return { ...current, fallDetectionEnabled: !currentlyEnabled };
    });
  }, [setGlobalSettings]);

  useRegisterActiveAppControls({
    id: "fall_detection",
    label: "Sturzerkennung",
    actions: [
      {
        id: "set_enabled",
        description:
          "Aktiviert oder deaktiviert die Hintergrund-Sturzerkennung ausdrücklich.",
        endAssistantSession: true,
        parameters: {
          type: "object",
          properties: { enabled: { type: "boolean" } },
          required: ["enabled"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (typeof args.enabled !== "boolean") {
            throw new Error("enabled muss wahr oder falsch sein.");
          }
          return { enabled: args.enabled };
        },
        execute: ({ enabled: requestedEnabled }) => {
          const nextEnabled = Boolean(requestedEnabled);
          setGlobalSettings((current) => ({
            ...current,
            fallDetectionEnabled: nextEnabled,
          }));
          return {
            message: `Sturzerkennung wurde ${
              nextEnabled ? "aktiviert" : "deaktiviert"
            }.`,
            state: { enabled: nextEnabled },
          };
        },
      },
    ],
    getState: () => ({ enabled }),
  });

  return (
    <main className={styles.app} aria-label="Sturzerkennung">
      <AccessibleButton
        type="button"
        intent={enabled ? "danger" : "confirm"}
        className={`${styles.toggle} ${enabled ? styles.enabled : styles.disabled}`}
        onClick={toggle}
        aria-pressed={enabled}
      >
        {enabled ? "Sturzerkennung deaktivieren" : "Sturzerkennung aktivieren"}
      </AccessibleButton>
      <DetectionDeveloperSettings flow="fall" />
    </main>
  );
}
