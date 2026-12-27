import { lazy } from "react";
import { IconMessages } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "whatsapp",
  icon: IconMessages,
  iconClassName: styles.whatsappIcon,
  Screen: lazy(() => import("@/app/menu/WhatsAppApp")),
} satisfies DeviceAppModule;
