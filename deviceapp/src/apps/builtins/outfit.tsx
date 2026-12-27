import { lazy } from "react";
import { IconShirt } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "outfit",
  icon: IconShirt,
  iconClassName: styles.weatherIcon,
  Screen: lazy(() => import("@/components/Everyday/Outfit")),
} satisfies DeviceAppModule;
