import { AppIcon, ScreenState } from "@/components/DeviceUI";
import { IconPhoto } from "@tabler/icons-react";
import { ReactNode } from "react";
import IntakeTrackingSettings from "@/components/AiScanner/VideoScanner/IntakeTrackingSettings";
import SettingsPagePanel from "../SettingsPagePanel";

type SettingsImageAnalysisPageProps = {
  content?: ReactNode;
};

export default function SettingsImageAnalysisPage({
  content,
}: SettingsImageAnalysisPageProps) {
  return (
    <SettingsPagePanel
      headingId="image-analysis-heading"
      eyebrow="Image Analysis"
      title="Image Analysis"
    >
      <IntakeTrackingSettings />
      {content || (
        <ScreenState compact kind="empty" title="Keine Bildanalyse verfügbar." icon={<AppIcon icon={IconPhoto} />} />
      )}
    </SettingsPagePanel>
  );
}
