import VideoScanner from "@/components/AiScanner/VideoScanner/VideoScan";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import { startDetectionDeveloperTest } from "@/lib/backgroundDetection";

export default function Einnahmeerkennung() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const enabled = globalSettings?.intakeDetectionEnabled === true;

  useRegisterActiveAppControls({
    id: "intake_detection",
    label: "Einnahmeerkennung",
    actions: [
      {
        id: "start_demo",
        description:
          "Startet die zehnsekündige Demo der Medikamenteneinnahmeerkennung.",
        endAssistantSession: true,
        execute: () => {
          startDetectionDeveloperTest("medicationIntake");
          return {
            message: "Die Einnahmeerkennung läuft jetzt zehn Sekunden.",
            state: { enabled, demo: "started" },
          };
        },
      },
      {
        id: "set_enabled",
        description:
          "Aktiviert oder deaktiviert die Hintergrund-Einnahmeerkennung ausdrücklich.",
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
            intakeDetectionEnabled: nextEnabled,
          }));
          return {
            message: `Einnahmeerkennung wurde ${
              nextEnabled ? "aktiviert" : "deaktiviert"
            }.`,
            state: { enabled: nextEnabled },
          };
        },
      },
    ],
    getState: () => ({ enabled }),
  });

  return <VideoScanner mode="intake-demo" />;
}
