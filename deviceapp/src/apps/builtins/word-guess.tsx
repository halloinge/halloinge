import { lazy } from "react";
import { IconTypography } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "word-guess",
  icon: IconTypography,
  iconClassName: styles.wordGuessIcon,
  hostBack: true,
  Screen: lazy(() => import("@/components/WordGuess/WordGuessApp")),
} satisfies DeviceAppModule;
