import { WellbeingApp } from "../lazyScreens";
import { IconPuzzle } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "activation",
  icon: IconPuzzle,
  iconClassName: styles.activationIcon,
  Screen({ onReturn }) {
    return <WellbeingApp onReturn={onReturn} kind="activation" />;
  },
} satisfies DeviceAppModule;
