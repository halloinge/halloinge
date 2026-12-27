import type { ComponentType } from "react";
import type { TablerIcon } from "@tabler/icons-react";
import type { MainMenuAppId } from "@/components/MainMenu/mainMenuApps";
import type { PhotoHuntTaskId } from "@/components/PhotoTreasureHunt/tasks";
import type { BuiltinView, MainMenuView } from "./routes";

export type AppScreenProps = {
  shortcutTarget?: string;
  view: BuiltinView;
  pathname: string;
  onNavigate: (view: MainMenuView) => void;
  onNavigatePath: (path: string) => void;
  onReturn: () => void;
  suspended: boolean;
  livePhotoHuntTaskId?: PhotoHuntTaskId | null;
  onPhotoHuntClose: () => void;
};

// These modules are compiled into the trusted device app. Remote packages are
// data only and can never register a component, callback, or native capability.
export type DeviceAppModule = {
  id: MainMenuAppId;
  icon: TablerIcon;
  iconClassName: string;
  pageClassName?: string;
} & (
  | {
      persistent: true;
      Screen: ComponentType<{ active: boolean; onReturn: () => void }>;
    }
  | {
      persistent?: false;
      hostBack?: boolean;
      loadingTitle?: string;
      Screen: ComponentType<AppScreenProps>;
    }
);
