import { useEffect, useRef, useState } from "react";
import { VIDEO_CALL_PAUSE_CAMERA_EVENT } from "@/components/VideoCall/mediaSession";
import styles from "./movementCoach.module.scss";

type Props = { src: string; poster: string; title: string };

export default function ExerciseInstructionVideo({ src, poster, title }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let mounted = true;
    video.muted = false;
    void video.play().catch(() => {
      if (mounted && !video.error) {
        setNeedsGesture(true);
        setMessage("Video antippen, um die Erklärung zu hören.");
      }
    });
    const pause = () => video.pause();
    const visibilityChanged = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
    return () => {
      mounted = false;
      video.pause();
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
    };
  }, [src]);

  const play = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.error) video.load();
    video.muted = false;
    void video.play().catch(() => {
      if (videoRef.current === video) setMessage("Video konnte nicht starten. Bitte noch einmal antippen.");
    });
  };

  return (
    <div
      className={styles.instructionPlayer}
      role={needsGesture ? "button" : undefined}
      tabIndex={needsGesture ? 0 : undefined}
      aria-label={needsGesture ? "Videoanleitung mit Ton starten" : undefined}
      onClick={needsGesture ? play : undefined}
      onKeyDown={needsGesture ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          play();
        }
      } : undefined}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        className={styles.instructionVideo}
        autoPlay
        playsInline
        preload="auto"
        aria-label={`Videoanleitung: ${title}`}
        onPlaying={() => { setNeedsGesture(false); setMessage(""); }}
        onError={() => { setNeedsGesture(false); setMessage("Video nicht verfügbar. Die Hinweise stehen unten."); }}
      />
      {message ? <p className={styles.instructionMessage} role="status">{message}</p> : null}
    </div>
  );
}
