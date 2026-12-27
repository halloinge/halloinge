import { MusicMakingApp } from "../lazyScreens";
import { IconMusic } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "music-making",
  icon: IconMusic,
  iconClassName: styles.musicMakingIcon,
  Screen({ view, onReturn, onNavigate }) {
    return (
      <MusicMakingApp
        view={view === "music-making-play" ? "player" : "selection"}
        onReturn={onReturn}
        onOpenPlayer={() => onNavigate("music-making-play")}
        onOpenSelection={() => onNavigate("music-making")}
      />
    );
  },
} satisfies DeviceAppModule;
