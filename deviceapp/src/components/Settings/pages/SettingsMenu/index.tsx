import { IconChevronRight } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { useEffect, useRef, useState } from "react";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { AccessibleButton, ChoiceNavigation, ReturnButton } from "@/components/DeviceUI";
import { type SETTINGS_ITEMS, settingsIcon, type SettingsDetailSection } from "../../settingsConfig";
import styles from "./menu.module.scss";

type SettingsMenuProps = {
  items: typeof SETTINGS_ITEMS;
  initialIndex: number;
  onNavigate: (view: SettingsDetailSection) => void;
  onClose: () => void;
};

export default function SettingsMenu({ items, initialIndex, onNavigate, onClose }: SettingsMenuProps) {
  const [index, setIndex] = useState(initialIndex);
  const selected = useRef<HTMLButtonElement>(null);
  const keyboard = useSelectionNavigation();
  useEffect(() => {
    if (keyboard) selected.current?.focus({ preventScroll: true });
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [keyboard, index]);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <ReturnButton onReturn={onClose} ariaLabel="Zurück zum Hauptmenü" />
        <h1>Einstellungen</h1>
      </header>

      <main className={styles.content}>
        <nav className={styles.list} aria-label="Einstellungen">
          {items.map((item, position) => (
            <AccessibleButton
              type="button"
              key={item.id}
              ref={position === index ? selected : undefined}
              onFocus={() => setIndex(position)}
              aria-current={position === index && keyboard ? "true" : undefined}
              kind="hidden"
              className={styles.item}
              onClick={() => onNavigate(item.id)}
            >
              <span className={styles.navigationIcon}>
                <AppIcon icon={settingsIcon(item.id)} />
              </span>
              <span className={styles.itemText}>
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </span>
              <AppIcon icon={IconChevronRight} className={styles.menuChevron} />
            </AccessibleButton>
          ))}
        </nav>
      </main>
      <ChoiceNavigation
        label="Einstellungen auswählen"
        title={items[index].label}
        index={index}
        count={items.length}
        onMove={setIndex}
        onSelect={() => onNavigate(items[index].id)}
      />
    </div>
  );
}
