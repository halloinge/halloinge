import { HomeAssistantApp, LocalHomeAssistantApp } from "../lazyScreens";
import { IconSmartHome } from "@tabler/icons-react";
import { ReturnButton } from "@/components/DeviceUI";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "home-assistant",
  icon: IconSmartHome,
  iconClassName: styles.homeAssistantIcon,
  Screen({ suspended, onReturn }) {
    return window.avatarmedikiShell?.homeAssistant
      ? <LocalHomeAssistantApp suspended={suspended} onReturn={onReturn} />
      : <><ReturnButton onReturn={onReturn} /><HomeAssistantApp /></>;
  },
} satisfies DeviceAppModule;
