import { useDeviceText, useDeviceAddressMode } from "@/components/DeviceAddress/context";
import { useEffect, useMemo, useState } from "react";
import { IconPlayerStopFilled, IconVolume } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton, StandardFlow, ScreenTitle } from "@/components/DeviceUI";
import { useDeviceControl, useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import { useVideoCall } from "@/components/VideoCall";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { configuredDeviceUiSettings } from "@/lib/deviceUi";
import { getDeviceCredential } from "@/lib/devicePairing";
import { GUIDE_SPEECH, guideSteps, resumeGuide } from "@/lib/deviceGuide";
import { GuideNarrator, type NarrationState } from "./GuideNarrator";
import styles from "./guide.module.scss";

export default function DeviceGuide({ onReturn }: { onReturn: () => void }) {
  const t = useDeviceText();
  const addressMode = useDeviceAddressMode();
  const { data: settings } = useGetDeviceSettingsQuery();
  const { playbackVolumePercent: effectiveVolumePercent, stopRadio } = useDeviceControl();
  const { voiceChatController } = useGlobal();
  const { callState, mockIncomingCall, contacts } = useVideoCall();
  const steps = guideSteps(configuredDeviceUiSettings(settings?.deviceUi).cardActivation);
  const storageKey = "inge.guide.step." + (getDeviceCredential()?.pairedAt || "demo");
  const [index, setIndex] = useState(() => {
    try { return resumeGuide(localStorage.getItem(storageKey), steps.length); }
    catch { return 0; }
  });
  useEffect(() => {
    try {
      if (index === steps.length - 1) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, String(index));
    } catch { /* Continue without saved progress. */ }
  }, [index, steps.length, storageKey]);
  const [state, setState] = useState<NarrationState>("idle");
  const narrator = useMemo(() => new GuideNarrator(setState), []);
  const step = steps[index];
  const busy = voiceChatController.isRecording || voiceChatController.isConnecting ||
    voiceChatController.isAssistantTurnActive || !["idle", "ended", "error"].includes(callState.phase);

  useEffect(() => narrator.setVolume(effectiveVolumePercent), [narrator, effectiveVolumePercent]);
  useEffect(() => {
    if (!busy) {
      stopRadio();
      void narrator.speak(step.id, addressMode);
    }
    return () => narrator.stop();
  }, [narrator, step.id, busy, stopRadio, addressMode]);

  const move = (delta: number) => {
    narrator.stop();
    setIndex(current => Math.max(0, Math.min(steps.length - 1, current + delta)));
    return { message: delta > 0 ? "Nächste Info." : "Vorherige Info." };
  };
  const replay = () => {
    if (!busy) { stopRadio(); void narrator.speak(step.id, addressMode); }
    return { message: busy ? "Die Sprachausgabe ist gerade belegt." : "Die Info wird vorgelesen." };
  };
  const practice = () => {
    if (busy) return { message: "Es läuft gerade ein Gespräch." };
    narrator.stop();
    mockIncomingCall(contacts.find(contact => contact.kind === "memo")?.id);
    return { message: "Der Übungsanruf startet." };
  };
  useRegisterActiveAppControls({
    id: "guide", label: "Anleitung",
    back: () => { narrator.stop(); onReturn(); return { message: "Das Hauptmenü ist geöffnet." }; },
    next: () => move(1), previous: () => move(-1),
    actions: [...(step.id === "practice" ? [{ id: "practice_call", description: "Startet einen lokalen Übungsanruf.", endAssistantSession: true, execute: practice }] : []),
      { id: "read", description: "Liest die aktuelle Info erneut vor.", endAssistantSession: true, execute: replay }],
    getState: () => ({ info: index + 1, title: step.title, reading: state === "playing" }),
    getNavigation: () => ({ kind: "step", current: index + 1, total: steps.length,
      currentLabel: step.title, previousLabel: "Zurück", nextLabel: "Weiter",
      hasPrevious: index > 0, hasNext: index < steps.length - 1 }),
  });

  return (
    <StandardFlow
      className={styles.guide}
      data-illustration={step.image}
      onReturn={onReturn}
      description={t(step.title)}
      position={`Info ${index + 1} von ${steps.length}`}
      navigationLabel="Anleitung durchblättern"
      atStart={index === 0}
      atEnd={index === steps.length - 1}
      onPrevious={() => move(-1)}
      onNext={() => move(1)}
      actions={
        <AccessibleButton onClick={state === "playing" || state === "loading" ? () => narrator.stop() : replay}
          disabled={busy} role={step.id === "practice" ? undefined : "enter"}
          icon={<AppIcon icon={state === "playing" || state === "loading" ? IconPlayerStopFilled : IconVolume} />}>
          {state === "playing" || state === "loading" ? "Vorlesen stoppen" : "Noch einmal hören"}
        </AccessibleButton>
      }
    >
      <section className={styles.content} aria-labelledby="guide-title">
        <img src={`/guide/${step.image}.png`} alt="" />
        <div className={styles.copy}>
          <ScreenTitle id="guide-title">{t(step.title)}</ScreenTitle>
          <p>{t(GUIDE_SPEECH[step.id])}</p>
          {step.id === "practice" && <AccessibleButton disabled={busy} role="enter" onClick={practice}>
            Übungsanruf starten
          </AccessibleButton>}
          {state !== "error" && (state === "loading" || busy) && <small role="status">{
            busy ? "Vorlesen pausiert während des Gesprächs." : "Die Stimme wird geladen …"}</small>}
        </div>
      </section>
    </StandardFlow>
  );
}
