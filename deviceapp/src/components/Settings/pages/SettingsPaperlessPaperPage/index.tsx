import PaperlessPaperScenarioControls from "../../../AiScanner/VideoScanner/PaperlessPaperScenarioControls";
import SettingsPagePanel from "../SettingsPagePanel";

export default function SettingsPaperlessPaperPage() {
  return (
    <SettingsPagePanel
      headingId="paperlesspaper-heading"
      eyebrow="PaperlessPaper"
      title="PaperlessPaper"
    >
      <PaperlessPaperScenarioControls />
    </SettingsPagePanel>
  );
}
