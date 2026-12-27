import { IconChevronLeft, IconChevronRight, IconCircleCheck } from "@tabler/icons-react";
import { AppIcon, Button } from "@/components/DeviceUI";
import Smilie from "../../../Smilie";
import {
  getSmilieExpression,
  SMILIE_EXPRESSION_OPTIONS,
  type SmilieExpression,
} from "../../../Smilie/expressions";
import { useGlobal } from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";

export default function SettingsSmiliePage() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const selectedExpression = getSmilieExpression(
    globalSettings?.smilieExpression,
  );
  const selectedIndex = SMILIE_EXPRESSION_OPTIONS.findIndex(
    (option) => option.id === selectedExpression,
  );
  const selectedOption = SMILIE_EXPRESSION_OPTIONS[selectedIndex];

  const selectExpression = (expression: SmilieExpression) => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      smilieExpression: expression,
    }));
  };

  const moveExpression = (direction: -1 | 1) => {
    const nextIndex =
      (selectedIndex + direction + SMILIE_EXPRESSION_OPTIONS.length) %
      SMILIE_EXPRESSION_OPTIONS.length;
    selectExpression(SMILIE_EXPRESSION_OPTIONS[nextIndex].id);
  };

  return (
    <SettingsPagePanel
      headingId="smilie-heading"
      eyebrow="Smilie configuration"
      title="Smilie configuration"
    >
      <div className={styles.content}>
        <div className={styles.previewStage}>
          <Smilie
            className={styles.previewSmilie}
            expression={selectedExpression}
            title={selectedOption.label}
          />
        </div>

        <div className={styles.previewControls}>
          <div className={styles.currentExpression}>
            <AppIcon icon={IconCircleCheck} />
            <span>
              <strong>{selectedOption.label}</strong>
              <small>Live expression preview</small>
            </span>
          </div>

          <div className={styles.stepControls}>
            <Button
              type="button"
              kind="secondary"
              onClick={() => moveExpression(-1)}
              icon={<AppIcon icon={IconChevronLeft} />}
            >
              Previous
            </Button>
            <Button
              type="button"
              kind="secondary"
              onClick={() => moveExpression(1)}
              icon={<AppIcon icon={IconChevronRight} />}
            >
              Next
            </Button>
          </div>
        </div>

        <div className={styles.expressionGrid} aria-label="Smilie expressions">
          {SMILIE_EXPRESSION_OPTIONS.map((option) => {
            const isSelected = option.id === selectedExpression;
            return (
              <Button kind="secondary"
                type="button"
                key={option.id}
                className={`${styles.expressionButton} ${
                  isSelected ? styles.expressionButtonActive : ""
                }`}
                onClick={() => selectExpression(option.id)}
                aria-pressed={isSelected}
              >
                <Smilie
                  className={styles.expressionSmilie}
                  expression={option.id}
                  title={option.label}
                  durationMs={0}
                />
                <span>{option.label}</span>
              </Button>
            );
          })}
        </div>
      </div>
    </SettingsPagePanel>
  );
}
