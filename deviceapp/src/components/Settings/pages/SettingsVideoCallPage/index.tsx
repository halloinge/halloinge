import { SettingsGroup, SwitchRow } from "@/components/DeviceUI";
import { useGlobal } from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import { isVideoCallAutoAcceptEnabled } from "../../../VideoCall/videoCallSettings";
import styles from "./page.module.scss";

export default function SettingsVideoCallPage() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const autoAcceptEnabled = isVideoCallAutoAcceptEnabled(
    globalSettings?.autoAcceptVideoCalls,
  );

  return (
    <SettingsPagePanel
      headingId="video-call-settings-heading"
      eyebrow="Videoanrufe"
      title="Videoanrufe"
    >
      <SettingsGroup title="Eingehende Anrufe">
        <SwitchRow
          label="Nach 30 Sekunden automatisch annehmen"
          aria-label="Videoanrufe nach 30 Sekunden automatisch annehmen"
          description="Der Videoanruf klingelt zunächst normal und kann weiterhin abgelehnt werden. Erfolgt keine Aktion, nimmt die Device-App ihn nach 30 Sekunden an. Telefonanrufe sind nicht betroffen."
          checked={autoAcceptEnabled}
          onChange={(enabled) => setGlobalSettings((current) => ({
              ...(current ?? {}),
              autoAcceptVideoCalls: enabled,
            }))}
        />
        <p className={styles.statusText} aria-live="polite">
          Automatische Annahme: {autoAcceptEnabled ? "Ein" : "Aus"}
        </p>
      </SettingsGroup>
    </SettingsPagePanel>
  );
}
