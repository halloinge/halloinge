import { Button, InlineLoading } from "@/components/DeviceUI/SettingsControls";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { lazy, Suspense, useState } from "react";
import { IconKeyboard } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import layout from "simple-keyboard-layouts/build/layouts/german";
import styles from "./settings.module.scss";

type OnScreenKeyboardProps = {
  fourKeys?: boolean;
  targetLabel?: string;
  allowNewLine?: boolean;
  onPress: (value: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onHide: () => void;
  onEnter?: () => void;
};

// The supported WebViews already provide the APIs polyfilled in the legacy bundle.
const Keyboard = lazy(() => import("react-simple-keyboard/build/index.modern.esm.js"));
const KEYBOARD_LAYOUT = layout.layout;

type KeyboardModifier = "default" | "shift" | "lock";

export default function OnScreenKeyboard({
  targetLabel,
  fourKeys,
  allowNewLine,
  onPress,
  onBackspace,
  onClear,
  onHide,
  onEnter,
}: OnScreenKeyboardProps) {
  const [modifier, setModifier] = useState<KeyboardModifier>("default");

  const { webKeyboard } = useKeyboardMode();
  if (!webKeyboard && !fourKeys) return null;

  const layoutName = modifier === "default" ? "default" : "shift";

  const handleKey = (button: string) => {
    switch (button) {
      case "{shift}":
        setModifier((current) => (current === "shift" ? "default" : "shift"));
        return;
      case "{lock}":
        setModifier((current) => (current === "lock" ? "default" : "lock"));
        return;
      case "{space}":
        onPress(" ");
        break;
      case "{tab}":
        onPress("\t");
        break;
      case "{enter}":
        if (onEnter) {
          onEnter();
        } else if (allowNewLine) {
          onPress("\n");
        }
        break;
      case "{bksp}":
        onBackspace();
        return;
      default:
        onPress(button);
        break;
    }

    if (modifier === "shift") {
      setModifier("default");
    }
  };

  return (
    <div
      className={styles.keyboard}
      aria-label="On-Screen-Keyboard"
      data-device-skip={fourKeys ? undefined : ""}
      data-four-keys={fourKeys || undefined}
      onClickCapture={(event) => {
        if (event.detail !== 0 || !(event.target instanceof Element)) return;
        const key = event.target.closest<HTMLElement>("[data-skbtn]")?.dataset.skbtn;
        if (key) {
          event.preventDefault();
          event.stopPropagation();
          handleKey(key);
        }
      }}
    >
      <div className={styles.keyboardHeader}>
        <div className={styles.keyboardTitle}>
          <AppIcon icon={IconKeyboard} />
          <span>{targetLabel || "Tastatur"}</span>
        </div>
        <div className={styles.keyboardActions}>
          <Button
            kind="secondary"
            type="button"
            className={styles.keyboardHeaderButton}
            onClick={onClear}
          >
            Leeren
          </Button>
          <Button
            kind="secondary"
            type="button"
            className={styles.keyboardHeaderButton}
            onClick={onHide}
          >
            Ausblenden
          </Button>
        </div>
      </div>

      <Suspense fallback={<InlineLoading description="Tastatur wird geladen …" />}>
        <Keyboard
          buttonTheme={[
            {
              class: styles.keyboardWideKey,
              buttons: "{tab} {lock} {shift} {enter} {bksp}",
            },
            {
              class: styles.keyboardSpaceKey,
              buttons: "{space}",
            },
            ...(modifier === "shift"
              ? [{ class: styles.keyboardKeyActive, buttons: "{shift}" }]
              : []),
            ...(modifier === "lock" ? [{ class: styles.keyboardKeyActive, buttons: "{lock}" }] : []),
          ]}
          display={{
            "{shift}": "⇧",
            "{lock}": "⇪",
            "{space}": "Leerzeichen",
            "{tab}": "Tab",
            "{enter}": "↵",
            "{bksp}": "⌫",
          }}
          layout={KEYBOARD_LAYOUT}
          layoutName={layoutName}
          onKeyPress={handleKey}
          preventMouseDownDefault
          stopMouseDownPropagation
          theme={`hg-theme-default ${styles.simpleKeyboard}`}
          useButtonTag
        />
      </Suspense>
    </div>
  );
}
