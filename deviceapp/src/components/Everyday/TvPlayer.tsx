import { useEffect, useRef, useState } from "react";
import { VideoPlayerControls } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import type { TvItem } from "@/lib/tvLibrary";

export function TvPlayer({ item, suspended, bookmark, onReturn }: {
  item: TvItem; suspended: boolean; bookmark: string; onReturn: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const { live, url, title, id, position } = item;
  const failed = () => setError("Die Sendung ist gerade nicht verfügbar.");
  const play = () => {
    if (suspended) return;
    void ref.current?.play().catch(reason => {
      if (reason?.name !== "AbortError" && reason?.name !== "NotAllowedError") failed();
    });
  };
  const toggle = () => {
    if (error) retry(value => value + 1);
    else if (ref.current?.paused) play();
    else ref.current?.pause();
    return { message: "Die Wiedergabe wird umgeschaltet." };
  };
  const seek = (seconds: number) => {
    const video = ref.current;
    if (video?.seekable.length) {
      const range = video.seekable.length - 1;
      video.currentTime = Math.max(video.seekable.start(range), Math.min(video.seekable.end(range), video.currentTime + seconds));
    }
  };
  useRegisterActiveAppControls({
    id: "tv_guide", label: title,
    back: () => { onReturn(); return { message: "Wiedergabe beendet." }; },
    actions: [{ id: "toggle_tv", description: "Sendung starten oder pausieren.", execute: toggle, endAssistantSession: true }],
    getState: () => ({ playing, live: !!live }),
  });
  const blocked = useRef(suspended);
  useEffect(() => {
    blocked.current = suspended;
    if (suspended) ref.current?.pause();
  }, [suspended]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let destroy: (() => void) | undefined;
    let disposed = false;
    setError("");
    const start = () => {
      if (position && Number.isFinite(video.duration) && position < video.duration) video.currentTime = position;
      if (!blocked.current) void video.play().catch(() => { /* User can still start playback manually. */ });
    };
    const save = () => {
      if (live || !Number.isFinite(video.duration) || !video.currentTime) return;
      try {
        if (video.ended || video.duration - video.currentTime < 3) {
          if (JSON.parse(localStorage.getItem(bookmark) || "null")?.url === url) localStorage.removeItem(bookmark);
        } else {
          localStorage.setItem(bookmark, JSON.stringify({ url, title, id, position: video.currentTime }));
        }
      } catch { /* Playback is independent of persistent storage. */ }
    };
    video.addEventListener("loadedmetadata", start, { once: true });
    video.addEventListener("pause", save);
    const timer = live ? undefined : window.setInterval(save, 10000);
    if (live && !video.canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js").then(({ default: Hls }) => {
        if (disposed) return;
        if (!Hls.isSupported()) { failed(); return; }
        const player = new Hls({ maxBufferLength: 20, capLevelToPlayerSize: true });
        destroy = () => player.destroy();
        player.on(Hls.Events.ERROR, (_, data) => { if (!disposed && data.fatal) failed(); });
        player.loadSource(url);
        player.attachMedia(video);
      }).catch(() => { if (!disposed) failed(); });
    } else video.src = url;
    return () => {
      disposed = true;
      video.removeEventListener("loadedmetadata", start);
      video.removeEventListener("pause", save);
      window.clearInterval(timer);
      save();
      video.pause();
      destroy?.();
      video.removeAttribute("src");
      video.load();
    };
  }, [live, url, id, title, position, bookmark, attempt]);
  return <VideoPlayerControls isPlaying={playing} onReturn={onReturn} returnLabel="Fernsehen beenden"
    onToggle={toggle} onSeek={seek} error={error} ariaLabel={title}>
    <video ref={ref} playsInline aria-label={title} onError={failed}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
  </VideoPlayerControls>;
}
