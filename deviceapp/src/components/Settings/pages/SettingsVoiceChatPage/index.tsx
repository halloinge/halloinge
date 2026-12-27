import { SettingsGroup, SwitchRow, Button, NativeInput, NativeSelect } from "@/components/DeviceUI";
import { useEffect, useMemo, useState } from "react";
import { AssistantUsage } from "./AssistantUsage";
import MicrophoneSensitivitySettings from "../../../AudioTest/MicrophoneSensitivitySettings";
import VoiceChatControls from "../../../AiScanner/VideoScanner/VoiceChatControls";
import {
  DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL,
  DEFAULT_MICROPHONE_ECHO_CANCELLATION,
  DEFAULT_MICROPHONE_NOISE_SUPPRESSION,
  DEFAULT_REALTIME_INPUT_NOISE_REDUCTION,
  DEFAULT_VAD_THRESHOLD,
  normalizeMicrophoneDeviceId,
  normalizeMicrophoneEchoCancellation,
  normalizeMicrophoneNoiseSuppression,
  normalizeRealtimeInputNoiseReduction,
  type RealtimeInputNoiseReduction,
} from "../../../LiveMedicationAudioChat/audioInputSettings";
import {
  DEFAULT_VAD_SILENCE_DURATION_MS,
  MAX_VAD_SILENCE_DURATION_MS,
  MIN_VAD_SILENCE_DURATION_MS,
  normalizeVadSilenceDurationMs,
  VAD_SILENCE_DURATION_STEP_MS,
} from "../../../LiveMedicationAudioChat/vadSettings";
import {
  useGlobal,
  type GlobalSettings,
} from "../../../Wrapper/GlobalProvider";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";

const NOISE_REDUCTION_OPTIONS: ReadonlyArray<{
  value: RealtimeInputNoiseReduction;
  label: string;
}> = [
  { value: "far_field", label: "Fernfeld – Laptop oder Raum (empfohlen)" },
  { value: "near_field", label: "Nahfeld – Headset oder nahes Mikrofon" },
  { value: "off", label: "Aus" },
];

export default function SettingsVoiceChatPage() {
  const { globalSettings, setGlobalSettings } = useGlobal();
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [microphoneListUnavailable, setMicrophoneListUnavailable] =
    useState(false);

  const microphoneDeviceId = normalizeMicrophoneDeviceId(
    globalSettings?.microphoneDeviceId,
  );
  const microphoneEchoCancellation = normalizeMicrophoneEchoCancellation(
    globalSettings?.microphoneEchoCancellation,
  );
  const microphoneNoiseSuppression = normalizeMicrophoneNoiseSuppression(
    globalSettings?.microphoneNoiseSuppression,
  );
  const realtimeInputNoiseReduction =
    normalizeRealtimeInputNoiseReduction(
      globalSettings?.realtimeInputNoiseReduction,
    );
  const vadSilenceDurationMs = normalizeVadSilenceDurationMs(
    globalSettings?.vadSilenceDurationMs,
  );

  const selectedMicrophoneIsMissing = useMemo(
    () =>
      Boolean(
        microphoneDeviceId &&
          !microphones.some(
            (microphone) => microphone.deviceId === microphoneDeviceId,
          ),
      ),
    [microphoneDeviceId, microphones],
  );

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.enumerateDevices) {
      setMicrophoneListUnavailable(true);
      return;
    }

    let active = true;
    const loadMicrophones = async () => {
      try {
        const devices = await mediaDevices.enumerateDevices();
        if (!active) return;
        setMicrophones(devices.filter((device) => device.kind === "audioinput"));
        setMicrophoneListUnavailable(false);
      } catch {
        if (active) setMicrophoneListUnavailable(true);
      }
    };

    void loadMicrophones();
    mediaDevices.addEventListener?.("devicechange", loadMicrophones);
    return () => {
      active = false;
      mediaDevices.removeEventListener?.("devicechange", loadMicrophones);
    };
  }, []);

  const updateSetting = <Key extends keyof GlobalSettings>(
    key: Key,
    value: GlobalSettings[Key],
  ) => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      [key]: value,
    }));
  };

  const resetRecommendedSettings = () => {
    setGlobalSettings((currentSettings) => ({
      ...(currentSettings ?? {}),
      microphoneEchoCancellation: DEFAULT_MICROPHONE_ECHO_CANCELLATION,
      microphoneNoiseSuppression: DEFAULT_MICROPHONE_NOISE_SUPPRESSION,
      microphoneAutoGainControl: DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL,
      realtimeInputNoiseReduction:
        DEFAULT_REALTIME_INPUT_NOISE_REDUCTION,
      vadThreshold: DEFAULT_VAD_THRESHOLD,
      vadSilenceDurationMs: DEFAULT_VAD_SILENCE_DURATION_MS,
    }));
  };

  return (
    <SettingsPagePanel
      headingId="voice-chat-heading"
      eyebrow="Sprach-Chat"
      title="Sprach-Chat"
    >
      <VoiceChatControls />
      <AssistantUsage />

      <SettingsGroup title="Mikrofon">
        <label className={styles.selectField}>
          <span>
            <strong>Eingabegerät</strong>
            <small>Das von Chrome verwendete Mikrofon.</small>
          </span>
          <NativeSelect
            value={microphoneDeviceId}
            onChange={(event) =>
              updateSetting("microphoneDeviceId", event.target.value)
            }
          >
            <option value="">System-/Browser-Standard</option>
            {selectedMicrophoneIsMissing ? (
              <option value={microphoneDeviceId}>
                Gespeichertes Mikrofon (nicht verfügbar)
              </option>
            ) : null}
            {microphones.map((microphone, index) => (
              <option key={microphone.deviceId} value={microphone.deviceId}>
                {microphone.label || `Mikrofon ${index + 1}`}
              </option>
            ))}
          </NativeSelect>
        </label>
        <p className={styles.helperText}>
          Kein „Stereo Mix“ oder virtuelles Audiogerät wählen. Gerätenamen
          erscheinen gegebenenfalls erst nach erteilter Mikrofonfreigabe.
        </p>
        {microphoneListUnavailable ? (
          <p className={styles.warningText}>
            Chrome konnte die verfügbaren Mikrofone nicht auflisten.
          </p>
        ) : null}

        <SwitchRow
          label="Echounterdrückung"
          description="Verhindert, dass Lautsprecherton erneut als Sprache erkannt wird."
          checked={microphoneEchoCancellation}
          onChange={(checked) =>
            updateSetting("microphoneEchoCancellation", checked)
          }
        />
        <SwitchRow
          label="Rauschunterdrückung"
          description="Filtert gleichmäßige Raum-, Lüfter- und Mikrofonstörgeräusche in Chrome."
          checked={microphoneNoiseSuppression}
          onChange={(checked) =>
            updateSetting("microphoneNoiseSuppression", checked)
          }
        />
      </SettingsGroup>

      <MicrophoneSensitivitySettings />

      <SettingsGroup title="Spracherkennung">
        <label className={styles.selectField}>
          <span>
            <strong>Realtime-Rauschfilter</strong>
            <small>Filtert den Ton vor der Spracherkennung.</small>
          </span>
          <NativeSelect
            value={realtimeInputNoiseReduction}
            onChange={(event) =>
              updateSetting(
                "realtimeInputNoiseReduction",
                event.target.value as RealtimeInputNoiseReduction,
              )
            }
          >
            {NOISE_REDUCTION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </label>

        <label className={styles.numberField}>
          <span>
            <strong>VAD-Pause</strong>
            <small>{vadSilenceDurationMs} ms</small>
          </span>
          <NativeInput
            type="number"
            min={MIN_VAD_SILENCE_DURATION_MS}
            max={MAX_VAD_SILENCE_DURATION_MS}
            step={VAD_SILENCE_DURATION_STEP_MS}
            value={vadSilenceDurationMs}
            onChange={(event) =>
              updateSetting(
                "vadSilenceDurationMs",
                normalizeVadSilenceDurationMs(event.target.valueAsNumber),
              )
            }
          />
        </label>
        <div className={styles.rangeRow}>
          <NativeInput
            type="range"
            min={MIN_VAD_SILENCE_DURATION_MS}
            max={MAX_VAD_SILENCE_DURATION_MS}
            step={VAD_SILENCE_DURATION_STEP_MS}
            value={vadSilenceDurationMs}
            onChange={(event) =>
              updateSetting(
                "vadSilenceDurationMs",
                normalizeVadSilenceDurationMs(event.target.valueAsNumber),
              )
            }
            aria-label="VAD-Pause"
          />
        </div>
        <p className={styles.helperText}>
          Zeit ohne erkannte Sprache, bevor die Antwort beginnt.
        </p>

        <Button
          type="button"
          kind="secondary"
          onClick={resetRecommendedSettings}
        >
          Empfohlene Werte wiederherstellen
        </Button>
      </SettingsGroup>

      <p className={styles.infoText}>
        Mikrofonänderungen gelten ab dem nächsten Start des Sprach-Chats.
      </p>
    </SettingsPagePanel>
  );
}
