import { lazy } from "react";
import { IconPhotoQuestion } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "picture-quiz",
  icon: IconPhotoQuestion,
  iconClassName: styles.pictureQuizIcon,
  Screen: lazy(() => import("@/components/MainMenu/PictureQuizApp")),
} satisfies DeviceAppModule;
