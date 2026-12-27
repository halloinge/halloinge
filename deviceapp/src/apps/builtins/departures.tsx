import { lazy } from "react";
import { IconBus } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "departures",
  icon: IconBus,
  iconClassName: styles.calendarIcon,
  Screen: lazy(() => import("@/components/Everyday/Departures")),
} satisfies DeviceAppModule;
