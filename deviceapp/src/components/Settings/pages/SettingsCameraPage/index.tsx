import { AppIcon, ScreenState } from "@/components/DeviceUI";
import AudioTest from "../../../AudioTest";
import { IconCamera } from "@tabler/icons-react";
import { ReactNode } from "react";
import SettingsPagePanel from "../SettingsPagePanel";

type SettingsCameraPageProps = {
  content?: ReactNode;
};

export default function SettingsCameraPage({
  content,
}: SettingsCameraPageProps) {
  return (
    <SettingsPagePanel
      headingId="camera-heading"
      eyebrow="Geräte"
      title="Kamera & Audio"
    >
      <AudioTest />
      {content || (
        <ScreenState compact kind="empty" title="Keine Kamera verfügbar." icon={<AppIcon icon={IconCamera} />} />
      )}
    </SettingsPagePanel>
  );
}
