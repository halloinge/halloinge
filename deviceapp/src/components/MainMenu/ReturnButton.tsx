import { IconChevronLeft } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  AccessibleButton,
  type AccessibleButtonAppearance,
} from "@/components/AccessibleButton";
import styles from "./returnButton.module.scss";

type ReturnButtonProps = {
  onReturn: () => void;
  label?: string;
  ariaLabel?: string;
  appearance?: AccessibleButtonAppearance;
  inline?: boolean;
};

export default function ReturnButton({
  onReturn,
  label = "Zurück",
  ariaLabel = "Zurück zum Hauptmenü",
  appearance = "default",
  inline = false,
}: ReturnButtonProps) {
  return (
    <AccessibleButton
      type="button"
      appearance={appearance}
      className={`${styles.returnButton} ${inline ? styles.inlineReturnButton : ""}`}
      onClick={onReturn}
      aria-label={ariaLabel}
      role="back"
      data-device-skip=""
      icon={<AppIcon icon={IconChevronLeft} />}
      iconReverse
    >
      <span>{label}</span>
    </AccessibleButton>
  );
}
