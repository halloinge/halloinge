import { useEffect, useRef, useState } from "react";
import { needsDownloadNotice, startGermanCaptions } from "./germanCaptions";

interface Recognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(track: MediaStreamTrack): void;
  abort(): void;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}
type BrowserSpeech = { new (): Recognition };
type CaptionState = {
  preparation: "confirm" | "loading" | null;
  ready: boolean;
  enabled: boolean;
  peerEnabled: boolean;
  text: string;
  error: string;
};
const initial: CaptionState = { preparation: null, ready: false, enabled: false, peerEnabled: false, text: "", error: "" };

// One recognition instance per call. Only protocol support and activation status
// cross the RTC channel. A peer message can never turn recognition on locally.
export function connectCaptions(channel: RTCDataChannel, render: (state: CaptionState) => void) {
  let state = initial;
  let recognition: Recognition | null = null;
  let closeLocal: (() => void) | undefined;
  let selected: MediaStreamTrack | undefined;
  let disposed = false;
  const update = (patch: Partial<CaptionState>) => {
    state = { ...state, ...patch };
    render(state);
  };
  const send = (probe = false) => {
    if (channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify({ type: "captions.status", enabled: state.enabled, probe }));
      return true;
    } catch { return false; }
  };
  const receive = (event: MessageEvent) => {
    if (typeof event.data !== "string" || event.data.length > 120) return;
    try {
      const data = JSON.parse(event.data);
      if (data?.type !== "captions.status" || typeof data.enabled !== "boolean") return;
      update({ ready: true, peerEnabled: data.enabled });
      if (data.probe === true) send();
    } catch { /* Other features share this channel. */ }
  };
  const stop = (error = "") => {
    selected?.removeEventListener?.("ended", ended);
    selected = undefined;
    closeLocal?.();
    closeLocal = undefined;
    const active = recognition;
    recognition = null;
    if (active) {
      active.onresult = active.onerror = active.onend = null;
      try { active.abort(); } catch { /* The browser may already have stopped. */ }
    }
    const notify = state.enabled;
    update({ preparation: null, enabled: false, text: "", error });
    if (notify) send();
  };
  const ended = () => stop();
  const toggle = (track?: MediaStreamTrack) => {
    if (disposed) return;
    if (state.enabled || state.preparation === "loading") return stop();
    if (!state.ready || channel.readyState !== "open" || track?.kind !== "audio" || track.readyState !== "live") {
      return stop("Untertitel sind bei diesem Anruf gerade nicht verfügbar.");
    }
    if (!selected) {
      selected = track;
      track.addEventListener?.("ended", ended, { once: true });
    }
    if (track !== selected) return stop();
    if (window.AudioContext && window.AudioWorkletNode) {
      if (!state.preparation && needsDownloadNotice()) {
        return update({ preparation: "confirm", error: "" });
      }
      update({ preparation: "loading", error: "" });
      const failed = () => stop("Untertitel konnten nicht starten. Bitte Verbindung prüfen und erneut versuchen.");
      try {
        closeLocal = startGermanCaptions(track, () => {
          if (disposed || track !== selected || channel.readyState !== "open") return false;
          update({ preparation: null, enabled: true });
          if (send()) return true;
          stop("Die Verbindung für Untertitel fehlt.");
          return false;
        }, value => update({ text: value.trim().slice(-180) }), failed);
      } catch { failed(); }
      return;
    }
    // Older clients may still provide an explicitly on-device browser engine.
    const browser = window as Window & { SpeechRecognition?: BrowserSpeech; webkitSpeechRecognition?: BrowserSpeech };
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    const unavailable = "Für Untertitel wird die deutsche Spracherkennung auf diesem Gerät benötigt.";
    try {
      if (!Speech) return stop(unavailable);
      const session = new Speech();
      if (!("processLocally" in session)) return stop(unavailable);
      session.processLocally = true;
      if (!session.processLocally) return stop(unavailable);
      session.lang = "de-DE";
      session.continuous = true;
      session.interimResults = true;
      session.onresult = ({ results }) => {
        if (recognition !== session) return;
        const latest = results[results.length - 1]?.[0]?.transcript?.trim();
        if (latest) update({ text: latest.slice(-180) });
      };
      session.onerror = () => { if (recognition === session) stop(unavailable); };
      session.onend = () => {
        if (recognition === session) stop("Untertitel beendet. Erneut auf „Untertitel“ tippen.");
      };
      recognition = session;
      update({ enabled: true, error: "" });
      if (!send()) return stop("Die Verbindung für Untertitel fehlt.");
      session.start(track);
    } catch { stop(unavailable); }
  };
  const open = () => send(true);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    channel.removeEventListener("message", receive);
    channel.removeEventListener("open", open);
    channel.removeEventListener("close", dispose);
    stop();
    update(initial);
  };
  channel.addEventListener("message", receive);
  channel.addEventListener("open", open);
  channel.addEventListener("close", dispose);
  open();
  return { toggle, dispose, cancel: () => stop() };
}

export function useCallCaptions(callId: string | null, channel: RTCDataChannel | null, stream: MediaStream | null) {
  const [state, setState] = useState(initial);
  const [large, setLarge] = useState(false);
  const [contrast, setContrast] = useState(false);
  const session = useRef<ReturnType<typeof connectCaptions> | null>(null);
  const track = stream?.getAudioTracks()[0];
  useEffect(() => {
    if (!channel || !callId) return;
    const current = connectCaptions(channel, setState);
    session.current = current;
    return () => {
      session.current = null;
      current.dispose();
    };
  }, [callId, channel, track]);

  return {
    ...state, large, contrast,
    label: state.enabled ? "Untertitel aus" : state.preparation === "loading" ? "Abbrechen" :
      state.preparation === "confirm" ? "Deutsch laden" : "Untertitel",
    notice: state.preparation === "confirm"
      ? "Für deutsche Untertitel werden etwa 50 MB geladen. Der Ton bleibt auf diesem Gerät."
      : state.preparation === "loading" ? "Deutsche Untertitel werden vorbereitet …" : state.error,
    cancel: () => session.current?.cancel(),
    toggle: () => session.current?.toggle(track),
    toggleLarge: () => setLarge(value => !value),
    toggleContrast: () => setContrast(value => !value),
  };
}
