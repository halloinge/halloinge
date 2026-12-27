import { IconCapsule } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "medication-intake",
  icon: IconCapsule,
  iconClassName: styles.intakeDetectionIcon,
  hostBack: true,
  Screen: lazy(() => import("@/app/menu/Einnahmeerkennung")),
} satisfies DeviceAppModule;
