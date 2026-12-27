import { IconPills } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "medication-station",
  icon: IconPills,
  iconClassName: styles.medicationIcon,
  loadingTitle: "Medikamente stellen wird geladen …",
  Screen: lazy(() => import("@/components/MedicationStation")),
} satisfies DeviceAppModule;
