import { lazy } from "react";
import { IconSunWind } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "weather",
  icon: IconSunWind,
  iconClassName: styles.weatherIcon,
  pageClassName: styles.weatherPage,
  hostBack: true,
  Screen: lazy(() => import("@/components/MainMenu/WeatherApp")),
} satisfies DeviceAppModule;
