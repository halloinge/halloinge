import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibleButton,
  ActionGroup,
  Disclosure,
  DisclosureTrigger,
  NativeSelect,
} from "@/components/DeviceUI";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { useDeviceControl } from "../DeviceControl";
import { useVideoCall } from "../VideoCall";
import AudioLevelMeter from "../AudioLevelMeter";
import MicrophoneSensitivitySettings from "./MicrophoneSensitivitySettings";
import {
  audioLevel,
  applyAudioOutput,
  getAudioDevices,
  validateAudioSelection,
  type AudioDevicesState,
} from "@/lib/audioDevices";
import { createVoiceChatAudioConstraints } from "../LiveMedicationAudioChat/audioInputSettings";
import styles from "./audioTest.module.scss";

type Phase = "idle" | "requesting" | "recording" | "ready" | "playing";
export default function AudioTest() {
  const t = useDeviceText();
  const { globalSettings, setGlobalSettings, voiceChatController } =
    useGlobal();
  const { effectiveVolumePercent, playbackVolumePercent } = useDeviceControl();
  const { callState } = useVideoCall();
  const [devices, setDevices] = useState<AudioDevicesState | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [hasRecording, setHasRecording] = useState(false);
  const [sensitivityBusy, setSensitivityBusy] = useState(false);
  const epoch = useRef(0);
  const media = useRef<{
    stream?: MediaStream;
    recorder?: MediaRecorder;
    context?: AudioContext;
    source?: MediaStreamAudioSourceNode;
    timer?: number;
  }>({});
  const audioRef = useRef<HTMLAudioElement>(null);
  const recordingUrl = useRef<string | null>(null);
  const selectedInput = globalSettings?.microphoneDeviceId || "";
  const selectedOutput = globalSettings?.audioOutputDeviceId || "";
  const busyElsewhere =
    voiceChatController.isRecording ||
    voiceChatController.isConnecting ||
    voiceChatController.isAssistantTurnActive ||
    !["idle", "ended", "error"].includes(callState.phase);
  const isCapturing = phase === "requesting" || phase === "recording";

  const refresh = useCallback(async () => {
    const state = await getAudioDevices(selectedInput, selectedOutput);
    setDevices(state);
  }, [selectedInput, selectedOutput]);
  useEffect(() => {
    let active = true;
    const update = async () => {
      const state = await getAudioDevices(selectedInput, selectedOutput);
      if (active) setDevices(state);
    };
    void update();
    navigator.mediaDevices?.addEventListener("devicechange", update);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener("devicechange", update);
    };
  }, [selectedInput, selectedOutput]);

  const releaseCapture = useCallback(() => {
    const current = media.current;
    media.current = {};
    window.clearInterval(current.timer);
    current.source?.disconnect();
    void current.context?.close().catch(() => undefined);
    if (current.recorder?.state !== "inactive") current.recorder?.stop();
    current.stream?.getTracks().forEach((track) => track.stop());
  }, []);
  const clearRecording = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current?.removeAttribute("src");
    if (recordingUrl.current) URL.revokeObjectURL(recordingUrl.current);
    recordingUrl.current = null;
  }, []);
  const invalidatePending = useCallback(() => {
    epoch.current++;
  }, []);
  const cancel = useCallback(() => {
    invalidatePending();
    releaseCapture();
    clearRecording();
    setHasRecording(false);
    setLevel(0);
    setSeconds(0);
    setPhase("idle");
  }, [releaseCapture, clearRecording, invalidatePending]);
  useEffect(() => {
    cancel();
    return () => {
      invalidatePending();
      releaseCapture();
      clearRecording();
    };
  }, [
    selectedInput,
    selectedOutput,
    cancel,
    releaseCapture,
    clearRecording,
    invalidatePending,
  ]);
  useEffect(() => {
    if (busyElsewhere) cancel();
  }, [busyElsewhere, cancel]);
  useEffect(() => {
    if (audioRef.current)
      audioRef.current.volume = playbackVolumePercent / 100;
  }, [playbackVolumePercent]);

  const select = async (kind: "input" | "output", deviceId: string) => {
    setError("");
    try {
      await validateAudioSelection(kind, deviceId);
      setGlobalSettings((current) => ({
        ...current,
        [kind === "input" ? "microphoneDeviceId" : "audioOutputDeviceId"]:
          deviceId,
      }));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Audioauswahl fehlgeschlagen."
      );
    }
  };
  const start = async () => {
    if (busyElsewhere || isCapturing || sensitivityBusy) return;
    cancel();
    const request = ++epoch.current;
    setError("");
    setPhase("requesting");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw new Error("Dieser Browser unterstützt keine Audioaufnahme.");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: createVoiceChatAudioConstraints(globalSettings || {}),
        video: false,
      });
      if (request !== epoch.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      media.current.stream = stream;
      const context = new AudioContext();
      media.current.context = context;
      await context.resume();
      if (request !== epoch.current) return;
      const source = context.createMediaStreamSource(stream);
      media.current.source = source;
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const recorder = new MediaRecorder(stream);
      media.current.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (request !== epoch.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType });
        releaseCapture();
        setLevel(0);
        if (!blob.size) {
          setError(
            "Es wurde kein Audio aufgenommen. Bitte versuche es erneut."
          );
          setPhase("idle");
          return;
        }
        recordingUrl.current = URL.createObjectURL(blob);
        setHasRecording(true);
        setPhase("ready");
      };
      recorder.onerror = () => {
        if (request === epoch.current) {
          cancel();
          setError("Die Audioaufnahme ist fehlgeschlagen.");
        }
      };
      for (const track of stream.getAudioTracks())
        track.onended = () => {
          if (request === epoch.current && media.current.stream === stream) {
            cancel();
            setError("Das Mikrofon wurde getrennt. Bitte verbinde es erneut.");
          }
        };
      recorder.start();
      setPhase("recording");
      const startedAt = performance.now();
      media.current.timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        setLevel(audioLevel(samples));
        setSeconds(
          Math.min(5, Math.floor((performance.now() - startedAt) / 1000))
        );
        if (performance.now() - startedAt >= 5000) releaseCapture();
      }, 100);
      void refresh();
    } catch {
      if (request !== epoch.current) return;
      cancel();
      setError(
        "Das Mikrofon konnte nicht geöffnet werden. Bitte prüfe die Auswahl und erlaube den Mikrofonzugriff."
      );
    }
  };
  const play = async () => {
    const audio = audioRef.current;
    if (!audio || !recordingUrl.current || busyElsewhere || sensitivityBusy) return;
    const request = epoch.current;
    setError("");
    try {
      audio.src = recordingUrl.current;
      await applyAudioOutput(audio, selectedOutput);
      if (request !== epoch.current) return;
      audio.currentTime = 0;
      await audio.play();
      if (request === epoch.current) setPhase("playing");
    } catch {
      if (request === epoch.current) {
        setError(
          "Die Aufnahme konnte nicht abgespielt werden. Bitte prüfe den Lautsprecher."
        );
        setPhase("ready");
      }
    }
  };
  return (
    <section className={styles.root} aria-labelledby="audio-test-heading">
      <h3 id="audio-test-heading">Audio auswählen und testen</h3>
      <p>
        {t("Sprich fünf Sekunden ins Mikrofon und spiele die Aufnahme anschließend ab. Sie bleibt auf diesem Gerät und wird beim Verlassen gelöscht.")}</p>
      <div className={styles.deviceFields}>
        {(["input", "output"] as const).map((kind) => {
          const value = kind === "input" ? selectedInput : selectedOutput;
          const options =
            (kind === "input" ? devices?.inputs : devices?.outputs) || [];
          return (
            <label key={kind}>
              {kind === "input"
                ? "Mikrofon"
                : "Lautsprecher für Sprachchat und Audiotest"}
              <NativeSelect
                value={value}
                disabled={
                  isCapturing ||
                  phase === "playing" ||
                  !devices?.available ||
                  (kind === "output" && !devices.outputSelectionAvailable)
                }
                onChange={(event) => void select(kind, event.target.value)}
              >
                <option value="">Systemstandard</option>
                {value && !options.some((d) => d.deviceId === value) ? (
                  <option value={value}>
                    Ausgewähltes Gerät nicht verfügbar
                  </option>
                ) : null}
                {options.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
          );
        })}
      </div>
      {devices?.message ? <p>{devices.message}</p> : null}
      {devices && !devices.outputSelectionAvailable ? (
        <p>
          Die Audioausgabe wird auf diesem Browser über die Systemeinstellungen
          gewählt.
        </p>
      ) : null}
      <Disclosure>
        <DisclosureTrigger>Mikrofonempfindlichkeit einstellen</DisclosureTrigger>
        <MicrophoneSensitivitySettings disabled={isCapturing || phase === "playing"} onChange={cancel} onBusyChange={setSensitivityBusy} />
      </Disclosure>
      {busyElsewhere ? (
        <p role="status">Bitte beende zuerst den Sprachchat oder Anruf.</p>
      ) : null}
      <AudioLevelMeter level={level} />
      <p role="status">
        {phase === "requesting"
          ? "Mikrofonzugriff wird angefragt …"
          : phase === "recording"
          ? `Aufnahme läuft: ${seconds} von 5 Sekunden`
          : phase === "playing"
          ? "Die Aufnahme wird abgespielt."
          : phase === "ready"
          ? "Aufnahme bereit zum Abspielen."
          : "Bereit für den Audiotest."}
      </p>
      {hasRecording && effectiveVolumePercent === 0 ? (
        <p>
          Das Gerät ist stummgeschaltet. Erhöhe die Lautstärke, um die Aufnahme
          zu hören.
        </p>
      ) : null}
      <ActionGroup ariaLabel="Audiotest">
        <AccessibleButton
          intent="primary"
          disabled={isCapturing || phase === "playing" || busyElsewhere || sensitivityBusy}
          onClick={() => void start()}
        >
          5 Sekunden aufnehmen
        </AccessibleButton>
        <AccessibleButton
          disabled={
            !hasRecording || phase === "playing" || isCapturing || busyElsewhere || sensitivityBusy
          }
          onClick={() => void play()}
        >
          Aufnahme abspielen
        </AccessibleButton>
        {isCapturing || phase === "playing" || hasRecording ? (
          <AccessibleButton onClick={cancel}>Test beenden</AccessibleButton>
        ) : null}
      </ActionGroup>
      {error ? <p role="alert">{error}</p> : null}
      <audio ref={audioRef} onEnded={() => setPhase("ready")} />
    </section>
  );
}
