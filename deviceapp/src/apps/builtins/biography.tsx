import { WellbeingApp } from "../lazyScreens";
import { IconBook } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "biography",
  icon: IconBook,
  iconClassName: styles.biographyIcon,
  Screen({ onReturn }) {
    return <WellbeingApp onReturn={onReturn} kind="biography" />;
  },
} satisfies DeviceAppModule;
