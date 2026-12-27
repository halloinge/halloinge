import { DocumentCamera } from "../lazyScreens";
import { IconZoomIn } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "reader",
  icon: IconZoomIn,
  iconClassName: styles.biographyIcon,
  Screen({ onReturn }) {
    return <DocumentCamera mode="reader" onReturn={onReturn} />;
  },
} satisfies DeviceAppModule;
