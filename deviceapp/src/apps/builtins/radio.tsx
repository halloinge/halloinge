import { IconRadio } from "@tabler/icons-react";
import { RadioApp } from "../lazyScreens";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "radio",
  icon: IconRadio,
  iconClassName: styles.radioIcon,
  Screen({ view, onReturn, onNavigate }) {
    return (
      <RadioApp
        view={view === "radio-play" ? "player" : "selection"}
        onReturn={onReturn}
        onOpenPlayer={() => onNavigate("radio-play")}
        onOpenSelection={() => onNavigate("radio")}
      />
    );
  },
} satisfies DeviceAppModule;
