import { lazy } from "react";
import { IconLibraryPhoto } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "photos",
  icon: IconLibraryPhoto,
  iconClassName: styles.photosIcon,
  Screen: lazy(() => import("@/components/MainMenu/PhotosApp")),
} satisfies DeviceAppModule;
