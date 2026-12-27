import { lazy } from "react";
import { IconListDetails } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "instructions",
  icon: IconListDetails,
  iconClassName: styles.biographyIcon,
  Screen: lazy(() => import("@/components/Everyday/Instructions")),
} satisfies DeviceAppModule;
