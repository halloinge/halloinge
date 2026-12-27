import { useCallback, useEffect, useRef, useState } from "react";
import { getDeviceCredential } from "@/lib/devicePairing";
import { loadDeviceMailbox } from "@/components/MainMenu/familyMailbox";

export function useRecipeTip(id: string | undefined, busy: boolean, volume: number, step: number) {
  const [status, setStatus] = useState<"idle" | "active" | "error">("idle");
  const request = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const stop = useCallback(() => {
    request.current?.abort();
    request.current = null;
    const audio = player.current;
    if (audio) {
      audio.pause();
      audio.onended = audio.onerror = null;
      URL.revokeObjectURL(audio.src);
      player.current = null;
    }
    setStatus("idle");
  }, []);
  useEffect(() => {
    if (busy) stop();
    return stop;
  }, [stop, busy, id, step]);
  const level = Math.min(1, Math.max(0, volume / 100));
  useEffect(() => {
    if (player.current) player.current.volume = level;
  }, [level]);
  const play = async () => {
    if (!id || busy || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("active");
    const fail = () => {
      if (!controller.signal.aborted) {
        stop();
        setStatus("error");
      }
    };
    try {
      const credential = getDeviceCredential();
      if (!credential) return fail();
      const [tip] = await loadDeviceMailbox(credential, controller.signal, [], { kind: "media", id });
      if (!tip) return fail();
      if (controller.signal.aborted || !tip.contentType.startsWith("audio/")) {
        URL.revokeObjectURL(tip.src);
        return fail();
      }
      const audio = new Audio(tip.src);
      player.current = audio;
      audio.volume = level;
      audio.onended = stop;
      audio.onerror = fail;
      await audio.play();
    } catch { fail(); }
  };
  return { play, stop, status };
}
