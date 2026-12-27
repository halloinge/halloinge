import { TelevisionSetup } from "@/components/VideoCall/TelevisionSwitch";
import { setKeyboardPreference, useKeyboardMode } from "@/lib/keyboardMode";
import { useState } from "react";
import { availableTimeZones, setDeviceTimeZone } from "@/lib/deviceTimeZone";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  IconCircleCheck,
  IconEyeOff,
  IconRotateClockwise,
  IconSunWind,
} from "@tabler/icons-react";
import { useGlobal } from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";
import { AppIcon, Button, Select } from "@/components/DeviceUI";

export default function SettingsSystemPage() {
  const keyboard = useKeyboardMode();
  const { local, timeZone } = useAppTimeZone();
  const [status, setStatus] = useState("");
  const zones = [...new Set([...availableTimeZones(), timeZone])].sort();
  const { globalSettings, setGlobalSettings } = useGlobal();
  const lowPerformanceMode = Boolean(globalSettings?.lowPerformanceMode);
  const weatherOpen = Boolean(globalSettings?.weatherOpen);

  const toggleLowPerformanceMode = () => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      lowPerformanceMode: !currentSettings?.lowPerformanceMode,
    }));
  };

  const toggleWeather = () => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      weatherOpen: !currentSettings?.weatherOpen,
    }));
  };

  const reloadApp = () => {
    window.location.reload();
  };

  return (
    <SettingsPagePanel
      headingId="system-heading"
      eyebrow="System & Widgets"
      title="System & Widgets"
    >
      <TelevisionSetup />
      <div className={styles.systemActions}>
        <Select id="keyboard-mode" labelText="Bildschirmtastatur"
          value={keyboard.preference} disabled={keyboard.changing}
          onChange={event => {
            void setKeyboardPreference(event.target.value)
              .then(() => setStatus("Tastaturauswahl gespeichert."))
              .catch(() => setStatus("Die Tastatur konnte nicht umgestellt werden. Bitte erneut versuchen."));
          }}>
          <option value="auto">Automatisch (passend zum Gerät)</option>
          <option value="web">Web-Tastatur der Anwendung</option>
          <option value="system">Systemtastatur des Geräts</option>
        </Select>
        <p>Automatisch: im Web die Web-Tastatur, auf Balena und Android die
          Systemtastatur. Es wird immer nur eine Bildschirmtastatur verwendet.</p>
        <Select
          id="device-time-zone"
          labelText="Zeitzone des Tablets"
          value={local || ""}
          onChange={(event) => {
            try {
              setDeviceTimeZone(event.target.value);
              setStatus("Zeitzone gespeichert.");
            } catch {
              setStatus(
                "Die Zeitzone konnte nicht gespeichert werden. Bitte versuche es erneut."
              );
            }
          }}
        >
          <option value="">Companion-Vorgabe (sonst Europa/Berlin)</option>
          {zones.map((zone) => (
            <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>
          ))}
        </Select>
        <p>
          Aktive Zeitzone: {timeZone}. Sommer- und Winterzeit werden automatisch
          berücksichtigt. Die Auswahl gilt für Uhr, Startbildschirm, Kalender,
          Medikamentenplan und Tagesroutinen in dieser App.
        </p>
        <p role="status">{status}</p>
        <Button
          type="button"
          kind="secondary"
          onClick={toggleLowPerformanceMode}
          icon={
            <AppIcon icon={lowPerformanceMode ? IconCircleCheck : IconEyeOff} />
          }
        >
          Preview Sparmodus
        </Button>
        <Button
          type="button"
          kind="secondary"
          onClick={reloadApp}
          icon={<AppIcon icon={IconRotateClockwise} />}
        >
          Reload
        </Button>
        <Button
          type="button"
          kind="secondary"
          onClick={toggleWeather}
          icon={
            <AppIcon icon={weatherOpen ? IconCircleCheck : IconSunWind} />
          }
        >
          Weather
        </Button>
      </div>
    </SettingsPagePanel>
  );
}
