import { lazy } from "react";
import { IconToolsKitchen2 } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "meal-plan",
  icon: IconToolsKitchen2,
  iconClassName: styles.providersIcon,
  Screen: lazy(() => import("@/components/Everyday/Meals")),
} satisfies DeviceAppModule;
