import { lazy } from "react";
import { IconPalette } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "painting",
  icon: IconPalette,
  iconClassName: styles.paintingIcon,
  Screen: lazy(() => import("@/components/PaintingApp")),
} satisfies DeviceAppModule;
