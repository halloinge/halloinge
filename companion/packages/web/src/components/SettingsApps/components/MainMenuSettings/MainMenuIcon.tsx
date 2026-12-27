import React, { useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { type TablerIcon } from "@tabler/icons-react";
import styles from "../../styles.module.scss";

export function configuredIconStyle(value: unknown): "standard" | "familiar" {
  return value === "familiar" ? "familiar" : "standard";
}

export default function MainMenuIcon({
  appId,
  iconStyle,
  fallback,
  className,
  standardClassName,
}: {
  appId: string;
  iconStyle: "standard" | "familiar";
  fallback: TablerIcon;
  className: string;
  standardClassName: string;
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = `/menu-icons/familiar-v1/${appId}.png`;
  const familiar = iconStyle === "familiar" && failedSource !== source;

  return (
    <span
      className={`${className} ${familiar ? styles.mainMenuFamiliarIcon : standardClassName}`}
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
