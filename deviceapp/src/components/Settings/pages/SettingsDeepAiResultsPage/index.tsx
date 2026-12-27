import { AppIcon, ScreenState } from "@/components/DeviceUI";
import { IconBrain } from "@tabler/icons-react";
import VideoScanDeepAiResults from "../../../AiScanner/VideoScanner/VideoScanDeepAiResults";
import SettingsPagePanel from "../SettingsPagePanel";

type SettingsDeepAiResultsPageProps = {
  deepAiResult?: any | null;
};

export default function SettingsDeepAiResultsPage({
  deepAiResult,
}: SettingsDeepAiResultsPageProps) {
  return (
    <SettingsPagePanel
      headingId="deep-ai-results-heading"
      eyebrow="Deep AI Results"
      title="Deep AI Results"
    >
      {deepAiResult !== undefined ? (
        <VideoScanDeepAiResults deepAiResult={deepAiResult} />
      ) : (
        <ScreenState compact kind="empty" title="Keine Deep-AI-Ergebnisse verfügbar." icon={<AppIcon icon={IconBrain} />} />
      )}
    </SettingsPagePanel>
  );
}
