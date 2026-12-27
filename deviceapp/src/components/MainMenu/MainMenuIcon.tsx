import { useState } from "react";
import type { TablerIcon } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import type { PACKAGE_ICONS } from "@/apps/builtins.generated";
import type { MainMenuAppId, MainMenuIconStyle } from "./mainMenuApps";
import styles from "./mainMenu.module.scss";

export default function MainMenuIcon({
  appId,
  iconStyle,
  fallback,
  standardClassName,
}: {
  appId: MainMenuAppId | "settings" | (typeof PACKAGE_ICONS)[keyof typeof PACKAGE_ICONS] | null;
  iconStyle: MainMenuIconStyle;
  fallback: TablerIcon;
  standardClassName: string;
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = appId && `/menu-icons/familiar-v1/${appId}.png`;
  const familiar = source && iconStyle === "familiar" && failedSource !== source;

  return (
    <span
      className={`${styles.tileIcon} ${familiar ? styles.familiarIcon : standardClassName}`}
      aria-hidden="true"
    >
      {familiar ? (
        <img
          src={source}
          alt=""
          width={512}
          height={512}
          draggable={false}
          onError={() => setFailedSource(source)}
        />
      ) : (
        <AppIcon icon={fallback} />
      )}
    </span>
  );
}
