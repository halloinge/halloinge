import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import { lazy, Suspense, useState } from "react";
import { ContentNavigation, ReturnButton, ScreenState } from "@/components/DeviceUI";
import { useGlobal } from "../Wrapper/GlobalProvider";
import SettingsBasePromptPage from "./pages/SettingsBasePromptPage";
import SettingsCameraPage from "./pages/SettingsCameraPage";
import SettingsDeepAiResultsPage from "./pages/SettingsDeepAiResultsPage";
import SettingsDeviceInfoPage from "./pages/SettingsDeviceInfoPage";
import SettingsImageAnalysisPage from "./pages/SettingsImageAnalysisPage";
import SettingsMenu from "./pages/SettingsMenu";
import SettingsNotificationsPage from "./pages/SettingsNotificationsPage";
import SettingsPaperlessPaperPage from "./pages/SettingsPaperlessPaperPage";
import SettingsPinPage from "./pages/SettingsPinPage";
import SettingsRemotePage from "./pages/SettingsRemotePage";
import SettingsSmiliePage from "./pages/SettingsSmiliePage";
import SettingsSystemPage from "./pages/SettingsSystemPage";
import SettingsVoiceChatPage from "./pages/SettingsVoiceChatPage";
import SettingsVideoCallPage from "./pages/SettingsVideoCallPage";
import SettingsWifiPage from "./pages/SettingsWifiPage";
import { SETTINGS_ITEMS, type SettingsView } from "./settingsConfig";
import styles from "./settings.module.scss";

const SettingsVideoRecorderPage = import.meta.env.DEV
  ? lazy(() => import("./pages/SettingsVideoRecorderPage"))
  : null;

type SettingsProps = {
  hasRemote: boolean;
  localPin?: boolean;
  onPinChange: (enabled: boolean) => void;
  view: SettingsView;
  onNavigate: (view: SettingsView) => void;
  onBack: () => void;
  onClose: () => void;
};

export default function Settings({ view, hasRemote, localPin, onPinChange, onNavigate, onBack, onClose }: SettingsProps) {
  const [lastView, setLastView] = useState<SettingsView>(view);
  const pages = useReadingPages<HTMLElement>(view);
  const title = SETTINGS_ITEMS.find((item) => item.id === view)?.label;
  const items = SETTINGS_ITEMS.filter(item =>
    (hasRemote || item.id !== "remote") && (localPin !== undefined || item.id !== "pin"));
  const { settingsCameraContent, settingsImageAnalysisContent, settingsDeepAiResult } = useGlobal();

  return (
    <div className={styles.overlay} role="dialog" aria-modal="false" aria-label="Einstellungen">
      <div className={styles.maintenanceBanner} role="status">
        Wartungsmodus · wird automatisch geschlossen
      </div>
      {view === "menu" || !items.some(item => item.id === view) ? (
        <SettingsMenu
          items={items}
          initialIndex={Math.max(
            0,
            items.findIndex((item) => item.id === lastView),
          )}
          onNavigate={(id) => {
            setLastView(id);
            onNavigate(id);
          }}
          onClose={onClose}
        />
      ) : (
        <div className={styles.detailPage}>
          <ReturnButton onReturn={onBack} ariaLabel="Zurück zu Einstellungen" />

          <main key={view} ref={pages.ref} className={styles.content}>
            {view === "wifi" ? (
              <SettingsWifiPage />
            ) : view === "remote" ? (
              <SettingsRemotePage />
            ) : view === "pin" ? (
              <SettingsPinPage enabled={!!localPin} onChange={onPinChange} onBack={onBack} />
            ) : view === "baseprompt" ? (
              <SettingsBasePromptPage />
            ) : view === "imageanalysis" ? (
              <SettingsImageAnalysisPage content={settingsImageAnalysisContent} />
            ) : view === "camera" ? (
              <SettingsCameraPage content={settingsCameraContent} />
            ) : view === "video-recorder" && SettingsVideoRecorderPage ? (
              <Suspense fallback={<ScreenState kind="loading" title="Wird geladen …" />}>
                <SettingsVideoRecorderPage />
              </Suspense>
            ) : view === "notifications" ? (
              <SettingsNotificationsPage />
            ) : view === "smilie" ? (
              <SettingsSmiliePage />
            ) : view === "voicechat" ? (
              <SettingsVoiceChatPage />
            ) : view === "videocall" ? (
              <SettingsVideoCallPage />
            ) : view === "deviceinfo" ? (
              <SettingsDeviceInfoPage />
            ) : view === "deepairesults" ? (
              <SettingsDeepAiResultsPage deepAiResult={settingsDeepAiResult} />
            ) : view === "paperlesspaper" ? (
              <SettingsPaperlessPaperPage />
            ) : (
              <SettingsSystemPage />
            )}
          </main>
          {pages.total > 1 && (
            <ContentNavigation
              ariaLabel="Einstellungen durchblättern"
              statusTitle={title}
              status={
                <span>
                  Abschnitt {pages.page} von {pages.total}
                </span>
              }
              controllerEnabled={false}
              previousDisabled={!pages.previous}
              nextDisabled={!pages.next}
              onPrevious={() => pages.previous?.()}
              onNext={() => pages.next?.()}
            />
          )}
        </div>
      )}
    </div>
  );
}
