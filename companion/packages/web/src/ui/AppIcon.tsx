import React from "react";
import type { TablerIcon } from "@tabler/icons-react";

type AppIconProps = {
  icon?: TablerIcon;
  className?: string;
  size?: string | number;
};

/** Decorative icon. The surrounding control supplies the accessible name. */
export function AppIcon({ icon: Icon, className, size = "1em" }: AppIconProps) {
  if (!Icon) return null;
  return (
    <Icon
      aria-hidden="true"
      focusable="false"
      size={size}
      className={className}
    />
  );
}
