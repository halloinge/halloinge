import { IconSunHigh } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "brightness",
  icon: IconSunHigh,
  iconClassName: styles.brightnessIcon,
  hostBack: true,
  Screen: lazy(() => import("@/components/MainMenu/BrightnessApp")),
} satisfies DeviceAppModule;
