import { lazy } from "react";
import { IconInfoCircle } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "guide",
  icon: IconInfoCircle,
  iconClassName: styles.biographyIcon,
  Screen: lazy(() => import("@/components/DeviceGuide")),
} satisfies DeviceAppModule;
