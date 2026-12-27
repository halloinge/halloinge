import { SpotifyApp } from "../lazyScreens";
import { createReactComponent } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

const IconEighthNote = createReactComponent("outline", "eighth-note", "EighthNote", [
  ["path", { d: "M12 17.5a4 3.5 0 1 1-8 0a4 3.5 0 1 1 8 0V3c3 2 7 2 7 7", key: "note" }],
]);

export default {
  id: "spotify",
  icon: IconEighthNote,
  iconClassName: styles.spotifyIcon,
  Screen({ view, onReturn, onNavigate }) {
    return (
      <SpotifyApp
        view={view === "spotify-play" ? "player" : "selection"}
        onReturn={onReturn}
        onOpenPlayer={() => onNavigate("spotify-play")}
        onOpenSelection={() => onNavigate("spotify")}
      />
    );
  },
} satisfies DeviceAppModule;
