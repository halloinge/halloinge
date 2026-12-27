import { IconMinus, IconPlus } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton } from "../AccessibleButton";

type VolumeControlProps = {
  source: string;
  percent: number;
  onAdjust: (delta: number) => void;
  className?: string;
};

// Keep both buttons in the surrounding transport group's focus order.
export default function VolumeControl({ source, percent, onAdjust, className }: VolumeControlProps) {
  return (
    <>
      <AccessibleButton
        type="button"
        className={className}
        onClick={() => onAdjust(-10)}
        disabled={percent <= 0}
        aria-label={`${source} leiser`}
        icon={<AppIcon icon={IconMinus} />}
        iconReverse
      >
        Leiser
      </AccessibleButton>
      <AccessibleButton
        type="button"
        className={className}
        onClick={() => onAdjust(10)}
        disabled={percent >= 100}
        aria-label={`${source} lauter`}
        icon={<AppIcon icon={IconPlus} />}
        iconReverse
      >
        Lauter
      </AccessibleButton>
    </>
  );
}
