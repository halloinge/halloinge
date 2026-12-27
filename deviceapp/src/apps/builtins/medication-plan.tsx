import { lazy } from "react";
import { IconClipboardList } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "medication-plan",
  icon: IconClipboardList,
  iconClassName: styles.medicationIcon,
  hostBack: true,
  Screen: lazy(() => import("@/components/MainMenu/MedicationPlan")),
} satisfies DeviceAppModule;
