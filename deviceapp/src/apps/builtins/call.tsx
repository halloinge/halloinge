import { IconPhone } from "@tabler/icons-react";
import { VideoCallDirectory } from "@/components/VideoCall";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "call",
  icon: IconPhone,
  iconClassName: styles.callIcon,
  hostBack: true,
  Screen: VideoCallDirectory,
} satisfies DeviceAppModule;
