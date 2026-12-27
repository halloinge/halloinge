import { useEffect } from "react";
import { deviceKey, selectedButtonLabel } from "./deviceKeyboard";

// Labels may contain names. Do not send them to a remote synthesis service.
export function localGermanVoice<T extends Pick<SpeechSynthesisVoice, "lang" | "localService">>(
  voices: readonly T[],
): T | undefined {
  return voices.find((voice) => voice.localService && /^de(?:[-_]|$)/i.test(voice.lang));
}

export function useSelectionSpeech(automatic: boolean, volumePercent: number) {
  useEffect(() => {
    const speech = window.speechSynthesis;
    if (!speech || !window.SpeechSynthesisUtterance || volumePercent <= 0) return;
    let pending = 0;
    let owned: SpeechSynthesisUtterance | null = null;
    const stop = () => {
      window.clearTimeout(pending);
      if (owned) {
        owned = null;
        speech.cancel();
      }
    };
    const read = () => {
      if (document.hidden || speech.speaking || speech.pending) return;
      const label = selectedButtonLabel();
      const voice = localGermanVoice(speech.getVoices());
      if (!label || !voice) return;
      const message = new SpeechSynthesisUtterance(label);
      message.voice = voice;
      message.lang = voice.lang;
      message.volume = Math.min(1, volumePercent / 100);
      message.rate = 0.9;
      message.onend = message.onerror = () => {
        if (owned === message) owned = null;
      };
      owned = message;
      speech.speak(message);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const key = deviceKey(event.key);
      if (key || event.key === "Tab") stop();
      if (event.key === "F2" && !event.repeat && !event.defaultPrevented) {
        event.preventDefault();
        stop();
        read();
      } else if (automatic && (key === "next" || key === "previous")) {
        // Wait for React to commit the new selection and skip intermediate steps when turning a dial.
        pending = window.setTimeout(() => {
          if (event.defaultPrevented) read();
        }, 180);
      }
    };
    speech.getVoices();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", stop, true);
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", stop, true);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [automatic, volumePercent]);
}
