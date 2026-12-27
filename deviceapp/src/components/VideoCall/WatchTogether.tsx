import { useEffect, useRef, useState } from "react";
import { exerciseSource } from "@/lib/callExercises";
import { getDeviceCredential } from "@/lib/devicePairing";
import { AccessibleButton } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { loadDeviceMailbox } from "../MainMenu/familyMailbox";
import type { CompanionDisplayPhoto } from "../MainMenu/companionPhotos";
import { readWatchCommand } from "./watchProtocol";
import styles from "./watchTogether.module.scss";

function send(channel: RTCDataChannel, type: string, id: string) {
  try { if (channel.readyState === "open") channel.send(JSON.stringify({ type, id })); }
  catch { /* Peer left. */ }
}

export function WatchTogether({ channel }: { channel: RTCDataChannel }) {
  const [id, select] = useState("");
  useEffect(() => {
    const closed = () => select("");
    const receive = (event: MessageEvent) => {
      const command = readWatchCommand(event.data);
      if (command?.type === "watch.open") select(command.id);
      if (command?.type === "watch.close") select(current => current === command.id ? "" : current);
    };
    channel.addEventListener("message", receive);
    channel.addEventListener("close", closed);
    return () => {
      channel.removeEventListener("message", receive);
      channel.removeEventListener("close", closed);
    };
  }, [channel]);
  return id ? <SharedItem key={id} id={id} channel={channel} close={() => select("")} /> : null;
}

function SharedItem({ id, channel, close }: { id: string; channel: RTCDataChannel; close: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [item, setItem] = useState<CompanionDisplayPhoto>();
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const credential = getDeviceCredential();
    let url = "";
    async function load() {
      if (!credential) throw new Error();
      const exercise = exerciseSource(id);
      if (exercise) {
        url = exercise;
        setItem({ id, src: exercise, title: "Gemeinsam üben", alt: "", contentType: "video/mp4" });
        return;
      }
      const [media] = await loadDeviceMailbox(credential, controller.signal, [], { kind: "media", id }, [],
        entry => !!entry.contentType?.match(/^(image|video)\//));
      if (!media) throw new Error();
      if (controller.signal.aborted) { URL.revokeObjectURL(media.src); return; }
      url = media.src;
      setItem(media);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    const receive = (event: MessageEvent) => {
      const video = player.current;
      const command = readWatchCommand(event.data);
      if (command?.type !== "watch.sync" || command.id !== id || !video || !Number.isFinite(video.duration)) return;
      if (Math.abs(video.currentTime - command.seconds) > (command.playing ? 0.8 : 0.08)) {
        video.currentTime = Math.min(video.duration, command.seconds);
      }
      if (!command.playing) { video.pause(); setBlocked(false); }
      else if (video.paused) void video.play().catch(() => setBlocked(true));
    };
    channel.addEventListener("message", receive);
    return () => {
      channel.removeEventListener("message", receive);
      controller.abort();
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      if (url) send(channel, "watch.stopped", id);
    };
  }, [id, channel]);
  useEffect(() => { if (failed) send(channel, "watch.failed", id); }, [failed, channel, id]);
  const ready = () => send(channel, "watch.ready", id);
  const resume = () => { void player.current?.play().catch(() => setBlocked(true)); };
  const stop = () => {
    if (!item) send(channel, "watch.stopped", id);
    close();
  };
  useRegisterActiveAppControls({
    id: "video_call", priority: 110, label: "Gemeinsam ansehen",
    back: () => { stop(); return { message: "Gemeinsame Ansicht beendet." }; },
    actions: [{ id: "stop_watching", description: "Gemeinsame Ansicht schließen. Der Anruf bleibt verbunden.",
      execute: () => { stop(); return { message: "Gemeinsame Ansicht beendet." }; } }],
    getState: () => ({ screen: "shared-media" }),
  });
  return <section className={styles.media} aria-label="Gemeinsam ansehen" data-sentry-block="">
    {failed ? <p role="status">Dieser Beitrag ist hier nicht verfügbar.</p>
      : !item ? <p role="status">Beitrag wird geladen …</p>
      : item.contentType.startsWith("video/") ?
        <video playsInline ref={player} src={item.src} onCanPlay={ready} onPlaying={() => setBlocked(false)}
          onLoadedMetadata={event => { event.currentTarget.volume = 0.35; }} onError={() => setFailed(true)} />
      : <img alt={item.alt} src={item.src} onLoad={ready} onError={() => setFailed(true)} />}
    <div>
      {blocked && <AccessibleButton role="enter" onClick={resume}>Video starten</AccessibleButton>}
      <AccessibleButton role="back" onClick={stop}>Ansicht schließen</AccessibleButton>
    </div>
  </section>;
}
