import type { TablerIcon } from "@tabler/icons-react";
import { cn } from "./utils";

type AppIconProps = {
  icon: TablerIcon;
  className?: string;
  spin?: boolean;
};

/** The label belongs to the surrounding control. Scale with its text. */
export function AppIcon({ icon: Icon, className, spin }: AppIconProps) {
  return (
    <Icon
      aria-hidden="true"
      focusable="false"
      size="1em"
      stroke={2.25}
      className={cn(
        "inline-block shrink-0 align-[-0.125em]",
        spin && "motion-safe:animate-spin",
        className,
      )}
    />
  );
}
