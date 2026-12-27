import { IconCapture } from "@tabler/icons-react";
import Szenarien from "@/app/menu/Szenarien";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "assistant",
  icon: IconCapture,
  iconClassName: styles.assistantIcon,
  persistent: true,
  Screen: Szenarien,
} satisfies DeviceAppModule;
