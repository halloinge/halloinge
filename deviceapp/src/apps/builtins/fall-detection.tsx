import { IconFall } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "fall-detection",
  icon: IconFall,
  iconClassName: styles.fallDetectionIcon,
  hostBack: true,
  Screen: lazy(() => import("@/app/menu/Sturzerkennung")),
} satisfies DeviceAppModule;
