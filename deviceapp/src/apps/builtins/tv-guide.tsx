import { lazy } from "react";
import { IconDeviceTv } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "tv-guide",
  icon: IconDeviceTv,
  iconClassName: styles.newsIcon,
  Screen: lazy(() => import("@/components/Everyday/Television")),
} satisfies DeviceAppModule;
