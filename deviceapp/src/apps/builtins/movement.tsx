import { MovementCoach } from "../lazyScreens";
import { IconWalk } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "movement",
  icon: IconWalk,
  iconClassName: styles.movementIcon,
  Screen({ onReturn }) {
    return <MovementCoach onReturnToMenu={onReturn} />;
  },
} satisfies DeviceAppModule;
