import { lazy } from "react";
import { IconUserHeart } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "providers",
  icon: IconUserHeart,
  iconClassName: styles.providersIcon,
  Screen: lazy(() => import("@/components/MainMenu/ProvidersApp")),
} satisfies DeviceAppModule;
