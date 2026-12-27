import { IconCalendarWeek } from "@tabler/icons-react";
import { lazy } from "react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "calendar",
  icon: IconCalendarWeek,
  iconClassName: styles.calendarIcon,
  hostBack: true,
  Screen: lazy(() => import("@/components/MainMenu/CalendarApp")),
} satisfies DeviceAppModule;
