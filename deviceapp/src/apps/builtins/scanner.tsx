import { DocumentCamera } from "../lazyScreens";
import { IconFileSearch } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "scanner",
  icon: IconFileSearch,
  iconClassName: styles.photosIcon,
  Screen({ onReturn }) {
    return <DocumentCamera mode="scanner" onReturn={onReturn} />;
  },
} satisfies DeviceAppModule;
