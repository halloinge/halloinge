import { lazy } from "react";
import { IconShoe } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "gait",
  icon: IconShoe,
  iconClassName: styles.gaitIcon,
  Screen: lazy(() => import("@/components/GaitAssessment")),
} satisfies DeviceAppModule;
