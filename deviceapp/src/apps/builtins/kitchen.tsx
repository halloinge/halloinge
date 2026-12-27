import { lazy } from "react";
import { IconChefHat } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "kitchen",
  icon: IconChefHat,
  iconClassName: styles.radioIcon,
  Screen: lazy(() => import("@/components/Everyday/Instructions")),
} satisfies DeviceAppModule;
