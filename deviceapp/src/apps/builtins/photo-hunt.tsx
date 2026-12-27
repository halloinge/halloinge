import { PhotoTreasureHunt } from "../lazyScreens";
import { IconSearch } from "@tabler/icons-react";
import styles from "@/components/MainMenu/mainMenu.module.scss";
import type { DeviceAppModule } from "../module";

export default {
  id: "photo-hunt",
  icon: IconSearch,
  iconClassName: styles.huntIcon,
  Screen({ livePhotoHuntTaskId, onPhotoHuntClose }) {
    return <PhotoTreasureHunt liveTaskId={livePhotoHuntTaskId} onClose={onPhotoHuntClose} />;
  },
} satisfies DeviceAppModule;
