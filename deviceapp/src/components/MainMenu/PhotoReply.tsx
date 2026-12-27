import { useEffect, useRef, useState } from "react";
import { AccessibleButton } from "@/components/DeviceUI";
import { reply } from "./familyMailbox";

export function VoiceReply({ photo, onBusy }: { photo: { id: string }; onBusy: (busy: boolean) => void }) {
  const [phase, setPhase] = useState<"idle" | "permission" | "recording" | "preview" | "sending">("idle");
  const [notice, setNotice] = useState("");
  const [audio, setAudio] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const generation = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stop = () => {
    const capture = recorder.current;
    if (capture?.state === "recording") capture.stop();
    capture?.stream.getTracks().forEach(track => track.stop());
    recorder.current = null;
  };
  useEffect(() => () => { generation.current++; stop(); onBusy(false); }, [onBusy]);
  useEffect(() => {
    if (!audio) return;
    const source = URL.createObjectURL(audio);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [audio]);
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setTimeout(stop, 12000);
    return () => window.clearTimeout(timer);
  }, [phase]);
  const clear = (message = "") => {
    generation.current++;
    stop();
    setNotice(message);
    setAudio(null);
    setUrl("");
    setPhase("idle");
    onBusy(false);
  };
  const start = async () => {
    const pending = ++generation.current;
    setPhase("permission");
    setNotice("");
    onBusy(true);
    let stream: MediaStream | undefined;
    try {
      const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (pending !== generation.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const capture = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 20000 });
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = event => chunks.push(event.data);
      capture.onerror = () => {
        if (pending === generation.current) clear("Aufnahme fehlgeschlagen.");
      };
      capture.onstop = () => {
        capture.stream.getTracks().forEach(track => track.stop());
        if (pending !== generation.current) return;
        const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
        if (!blob.size || blob.size > 49152) return clear("Bitte einen kürzeren Gruß aufnehmen.");
        setAudio(blob);
        setPhase("preview");
      };
      capture.start();
      setPhase("recording");
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (pending === generation.current) clear("Das Mikrofon ist gerade nicht verfügbar.");
    }
  };
  const send = async () => {
    if (!audio) return;
    setPhase("sending");
    const bytes = new Uint8Array(await audio.arrayBuffer());
    const data = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
    if (await reply(photo.id, { contentType: audio.type, data })) clear("Sprachgruß gesendet.");
    else { setPhase("preview"); setNotice("Senden fehlgeschlagen. Bitte erneut versuchen."); }
  };
  return <>
    {phase === "idle" && <AccessibleButton onClick={() => void start()}>Gruß aufnehmen</AccessibleButton>}
    {phase === "permission" && <span role="status">Mikrofon wird vorbereitet …</span>}
    {phase === "recording" && <AccessibleButton intent="danger" onClick={stop}>Aufnahme stoppen · bis 12 Sekunden</AccessibleButton>}
    {audio && <>
      <audio controls src={url || undefined} aria-label="Gruß anhören" />
      <AccessibleButton busy={phase === "sending"} onClick={() => void send()}>Gruß senden</AccessibleButton>
    </>}
    {phase !== "idle" && phase !== "sending" && <AccessibleButton onClick={() => clear()}>Verwerfen</AccessibleButton>}
    {notice && <span role="status">{notice}</span>}
  </>;
}
