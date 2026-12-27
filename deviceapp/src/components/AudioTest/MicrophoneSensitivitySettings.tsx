import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibleButton, SwitchRow, NativeInput, NativeSelect } from "@/components/DeviceUI";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { useVideoCall } from "../VideoCall";
import {
  DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL,
  DEFAULT_VAD_THRESHOLD,
  MIN_VAD_THRESHOLD,
  MAX_VAD_THRESHOLD,
  VAD_THRESHOLD_STEP,
  normalizeMicrophoneAutoGainControl,
  normalizeVadThreshold,
} from "../LiveMedicationAudioChat/audioInputSettings";
import {
  getAudioInputState,
  setMicrophoneBoost,
  type AudioInputState,
} from "@/lib/audioInputControl";
import styles from "./sensitivity.module.scss";

export default function MicrophoneSensitivitySettings({
  disabled = false,
  onChange,
  onBusyChange,
}: {
  disabled?: boolean;
  onChange?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { globalSettings, setGlobalSettings, voiceChatController } =
    useGlobal();
  const { callState } = useVideoCall();
  const [hardware, setHardware] = useState<AudioInputState | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  const active = useRef(false);
  const inUse =
    voiceChatController.isRecording ||
    voiceChatController.isConnecting ||
    voiceChatController.isAssistantTurnActive ||
    !["idle", "ended", "error"].includes(callState.phase);
  const blocked = disabled || inUse || saving;
  const gain = normalizeMicrophoneAutoGainControl(
    globalSettings?.microphoneAutoGainControl
  );
  const threshold = normalizeVadThreshold(globalSettings?.vadThreshold);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const state = await getAudioInputState();
      if (active.current && request === generation.current) setHardware(state);
    } catch {
      if (active.current && request === generation.current)
        setError("Mikrofonwerte konnten nicht geladen werden.");
    }
  }, []);
  useEffect(() => {
    active.current = true;
    void refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      active.current = false;
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, [refresh]);

  const saveBoost = async (id: string, db: number) => {
    if (blocked) return;
    const request = ++generation.current;
    setSaving(true);
    setError("");
    setMessage("");
    onBusyChange?.(true);
    try {
      const state = await setMicrophoneBoost(id, db);
      if (active.current && request === generation.current) {
        setHardware(state);
        onChange?.();
        setMessage(
          "Hardwareverstärkung gespeichert. Teste jetzt eine neue Aufnahme."
        );
      }
    } catch {
      if (active.current) {
        setError(
          "Die Hardwareverstärkung konnte nicht gespeichert werden. Bitte prüfe den angezeigten Wert und versuche es erneut."
        );
        await refresh();
      }
    } finally {
      onBusyChange?.(false);
      if (active.current) setSaving(false);
    }
  };
  return (
    <fieldset className={styles.root} disabled={blocked}>
      <legend>Mikrofonempfindlichkeit</legend>
      <SwitchRow
        label="Automatische Pegelanpassung"
        description="Hebt leise Sprache an. Empfohlen für Gespräche aus normalem Sitzabstand."
        checked={gain}
        onChange={(value) => {
          setGlobalSettings((current) => ({
            ...current,
            microphoneAutoGainControl: value,
          }));
          onChange?.();
        }}
      />
      <label className={styles.field}>
        <span>
          Erkennungsschwelle <strong>{threshold.toFixed(2)}</strong>
        </span>
        <NativeInput
          type="range"
          min={MIN_VAD_THRESHOLD}
          max={MAX_VAD_THRESHOLD}
          step={VAD_THRESHOLD_STEP}
          value={threshold}
          onChange={(event) => {
            const value = normalizeVadThreshold(event.target.valueAsNumber);
            setGlobalSettings((current) => ({
              ...current,
              vadThreshold: value,
            }));
            onChange?.();
          }}
          aria-label="Erkennungsschwelle"
        />
      </label>
      <p>
        Kleinere Werte erkennen leisere Sprache, können aber auch auf
        Raumgeräusche reagieren. Empfehlung: 0,50.
      </p>
      <AccessibleButton
        onClick={() => {
          setGlobalSettings((current) => ({
            ...current,
            microphoneAutoGainControl: DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL,
            vadThreshold: DEFAULT_VAD_THRESHOLD,
          }));
          onChange?.();
          setMessage(
            "Empfohlene Sprachwerte gespeichert. Sie gelten für den nächsten Sprachchat oder Audiotest."
          );
        }}
      >
        Empfohlene Sprachwerte verwenden
      </AccessibleButton>
      <p>
        Die Pegelanpassung gilt für Sprachchat und Audiotest. Die
        Erkennungsschwelle gilt für den Sprachchat.
      </p>
      {hardware?.supported ? (
        <div className={styles.hardware}>
          <h4>Zusätzliche Hardwareverstärkung</h4>
          {hardware.controls.map((control) => (
            <label className={styles.field} key={control.id}>
              <span>{control.label}</span>
              <NativeSelect
                value={control.currentDb ?? "mixed"}
                onChange={(event) =>
                  void saveBoost(control.id, Number(event.target.value))
                }
              >
                {control.currentDb === null ? (
                  <option value="mixed" disabled>
                    Kanäle unterschiedlich eingestellt
                  </option>
                ) : null}
                {control.currentDb !== null &&
                !control.optionsDb.includes(control.currentDb) ? (
                  <option value={control.currentDb} disabled>
                    Aktuell: +{control.currentDb} dB
                  </option>
                ) : null}
                {control.optionsDb.map((db) => (
                  <option key={db} value={db}>
                    {db === 0
                      ? "Aus (0 dB)"
                      : `+${db} dB${
                          db === 10 ? " – zum Einstieg empfohlen" : ""
                        }`}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ))}
          <p>
            Wirkt sofort auf die genannten Gerätemikrofone, auch in anderen
            Apps, und bleibt nach einem Neustart erhalten. Mit +10 dB beginnen.
            Bei verzerrter Aufnahme einen kleineren Wert wählen.
          </p>
        </div>
      ) : (
        <p>{hardware?.message || "Hardwareverstärkung wird geprüft …"}</p>
      )}
      {inUse ? (
        <p>
          Beende zuerst den Sprachchat oder Anruf, um die Empfindlichkeit zu
          ändern.
        </p>
      ) : null}
      {disabled ? <p>Beende zuerst den laufenden Audiotest.</p> : null}
      <p role="status">{saving ? "Verstärkung wird gespeichert …" : message}</p>
      {error ? (
        <div role="alert">
          <p>{error}</p>
          <AccessibleButton
            onClick={() => {
              setError("");
              void refresh();
            }}
          >
            Werte erneut laden
          </AccessibleButton>
        </div>
      ) : null}
    </fieldset>
  );
}
