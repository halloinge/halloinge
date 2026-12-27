import { IconClock } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "clock",
  icon: IconClock,
  iconClassName: styles.clockIcon,
  hostBack: true,
  Screen: lazy(() => import("@/components/MainMenu/ClockApp")),
} satisfies DeviceAppModule;
