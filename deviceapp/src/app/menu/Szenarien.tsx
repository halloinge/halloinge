import AiMedicationIntake from "@/components/AiMedicationIntake";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { ReturnButton } from "@/components/DeviceUI";
import styles from "./szenarien.module.scss";

type SzenarienProps = {
  active: boolean;
  onReturn: () => void;
};

export default function Szenarien({ active, onReturn }: SzenarienProps) {
  useRegisterActiveAppControls(
    {
      id: "scenarios",
      label: "Szenarien",
      getState: () => ({ status: active ? "open" : "background" }),
    },
    active,
  );

  return (
    <section
      className={`${styles.scenariosApp} ${
        active ? styles.scenariosAppActive : ""
      }`}
      aria-label="Szenarien"
      data-device-screen={active ? "" : undefined}
      inert={!active}
      aria-hidden={!active}
    >
      {active ? <ReturnButton onReturn={onReturn} /> : null}
      <div className={styles.content}>
        <AiMedicationIntake />
      </div>
    </section>
  );
}
