import { lazy } from "react";
import { IconNews } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "news",
  icon: IconNews,
  iconClassName: styles.newsIcon,
  Screen: lazy(() => import("@/components/MainMenu/NewsApp")),
} satisfies DeviceAppModule;
