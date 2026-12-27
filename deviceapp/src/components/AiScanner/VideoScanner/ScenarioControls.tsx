import { AppIcon, Button, NativeInput } from "@/components/DeviceUI";
import { useDeviceText } from "@/components/DeviceAddress/context";
import {
  IconAlertTriangle,
  IconClock,
  IconFall,
  IconPhoneCall,
  IconPills,
  IconWand,
  type TablerIcon,
} from "@tabler/icons-react";
import styles from "./scenarioControls.module.scss";

type Props = {
  delayScenarioStart: boolean;
  onToggleDelayScenarioStart: (checked: boolean) => void;
  onStartScenarioOne: () => void;
  onStartScenarioTwo: () => void;
  onStartScenarioThree: () => void;
  onStartScenarioFour: () => void;
  onStartScenarioFive: () => void;
  onStartScenarioSix: () => void;
  onStartScenarioSeven: () => void;
  onMockPillDispenserMoved: () => void;
  onMockIncomingCall: () => void;
};

type ScenarioButtonProps = {
  number: string;
  label: string;
  description: string;
  icon: TablerIcon;
  onClick: () => void;
};

function ScenarioButton({
  number,
  label,
  description,
  icon,
  onClick,
}: ScenarioButtonProps) {
  return (
    <Button kind="secondary" type="button" onClick={onClick} className={styles.scenarioButton}>
      <span className={styles.scenarioButtonNumber} aria-hidden="true">
        {number}
      </span>
      <span className={styles.scenarioButtonIcon} aria-hidden="true">
        <AppIcon icon={icon} />
      </span>
      <span className={styles.scenarioButtonLabel}>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
    </Button>
  );
}

export default function ScenarioControls({
  delayScenarioStart,
  onToggleDelayScenarioStart,
  onStartScenarioOne,
  onStartScenarioThree,
  onStartScenarioSix,
  onStartScenarioSeven,
  onMockPillDispenserMoved,
  onMockIncomingCall,
}: Props) {
  const t = useDeviceText();
  return (
    <section className={styles.scenarioPicker} aria-labelledby="scenario-title">
      <header className={styles.scenarioHeader}>
        <span className={styles.eyebrow}>Testbereich</span>
        <h1 id="scenario-title">Assistenz-Szenarien</h1>
        <p>{t("Wähle eine Situation aus, um den Ablauf direkt zu starten.")}</p>
      </header>

      <div className={styles.scenarioButtons}>
        <ScenarioButton
          number="M"
          label="Pillenspender bewegt"
          description="Bewegung des Spenders simulieren"
          icon={IconPills}
          onClick={onMockPillDispenserMoved}
        />
        <ScenarioButton
          number="1"
          label="Reguläre Einnahme"
          description="Normalen Einnahmeablauf testen"
          icon={IconClock}
          onClick={onStartScenarioOne}
        />
        <ScenarioButton
          number="3"
          label="Rückfrage-Chat"
          description="Rückfrage zur Einnahme anzeigen"
          icon={IconWand}
          onClick={onStartScenarioThree}
        />
        <ScenarioButton
          number="4"
          label="Große rote Warnung"
          description="Dringende Warnansicht anzeigen"
          icon={IconAlertTriangle}
          onClick={onStartScenarioSix}
        />
        <ScenarioButton
          number="7"
          label="Sturzerkennung"
          description="Erkennung und Alarmierung testen"
          icon={IconFall}
          onClick={onStartScenarioSeven}
        />
        <ScenarioButton
          number="8"
          label="Eingehender Anruf"
          description="Anruf auf dem Gerät simulieren"
          icon={IconPhoneCall}
          onClick={onMockIncomingCall}
        />
      </div>

      <label className={styles.scenarioDelayToggle}>
        <NativeInput
          type="checkbox"
          checked={delayScenarioStart}
          onChange={(event) =>
            onToggleDelayScenarioStart(event.currentTarget.checked)
          }
        />
        <span className={styles.toggleTrack} aria-hidden="true">
          <span />
        </span>
        <span className={styles.toggleCopy}>
          <strong>Verzögert starten</strong>
          <small>{t("Gibt dir vor dem Szenario einen kurzen Vorlauf.")}</small>
        </span>
      </label>
    </section>
  );
}
