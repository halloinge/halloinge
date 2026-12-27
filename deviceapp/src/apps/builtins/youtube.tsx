import { YouTubeApp } from "../lazyScreens";
import { IconBrandYoutube } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "youtube",
  icon: IconBrandYoutube,
  iconClassName: styles.youtubeIcon,
  Screen({ view, pathname, onReturn, onNavigatePath }) {
    return (
      <YouTubeApp
        view={view === "youtube-play" ? "player" : "selection"}
        pathname={pathname}
        onReturn={onReturn}
        onNavigatePath={onNavigatePath}
      />
    );
  },
} satisfies DeviceAppModule;
