import React, { useEffect, useState } from "react";
import { Actions, Button, Hint, NativeInput, Select } from "ui";
import type { IntakePreviews } from "./intakePreviews";
import IntakePreviewFrame from "./IntakePreviewFrame";
import styles from "./intakeTests.module.scss";

export default function IntakePreviewAnimation({ frames, background, showSkeleton = true }: {
  showSkeleton?: boolean;
  frames: IntakePreviews["frames"];
  background: NonNullable<IntakePreviews["background"]>;
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const current = Math.min(index, frames.length - 1);

  useEffect(() => {
    if (!playing || current < 0 || current >= frames.length - 1) return;
    const interval = Date.parse(frames[current + 1].capturedAt) - Date.parse(frames[current].capturedAt);
    const delay = (Number.isFinite(interval) && interval > 0 ? interval : 200) / speed;
    // Only one SVG changes per captured frame. No extra images, encoding or requests.
    const timer = window.setTimeout(() => {
      setIndex(current + 1);
      if (current + 1 === frames.length - 1) setPlaying(false);
    }, Math.max(40, delay));
    return () => window.clearTimeout(timer);
  }, [playing, current, frames, speed]);

  useEffect(() => {
    const pauseWhenHidden = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => document.removeEventListener("visibilitychange", pauseWhenHidden);
  }, []);

  if (current < 0) return null;
  const seek = (next: number) => { setPlaying(false); setIndex(next); };
  return <div className={styles.previewAnimation}>
    <Actions className={styles.toolbar}>
      <Button type="button" disabled={frames.length < 2} onClick={() => {
        if (!playing && current === frames.length - 1) setIndex(0);
        setPlaying(!playing);
      }}>{playing ? "Pause" : current === frames.length - 1 && frames.length > 1 ? "Erneut abspielen" : "Abspielen"}</Button>
      <Button type="button" kind="secondary" disabled={current === 0} onClick={() => seek(current - 1)}>Vorheriges Bild</Button>
      <Button type="button" kind="secondary" disabled={current === frames.length - 1} onClick={() => seek(current + 1)}>Nächstes Bild</Button>
      <Select labelText="Geschwindigkeit" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
          <option value={0.5}>0,5×</option><option value={1}>1×</option>
          <option value={2}>2×</option><option value={4}>4×</option>
        </Select>
    </Actions>
    <label className={styles.previewTimeline}>Bild {current + 1} von {frames.length}
      <NativeInput aria-label="Bild in der Animation" type="range" min={0} max={Math.max(0, frames.length - 1)}
        value={current} disabled={frames.length < 2} aria-valuetext={`Bild ${current + 1} von ${frames.length}`}
        onChange={(event) => seek(Number(event.target.value))} />
    </label>
    <IntakePreviewFrame frame={frames[current]} background={background} showSkeleton={showSkeleton} />
    <Hint>{frames.length < 2 ? "Für eine Animation werden mindestens zwei Bilder benötigt."
      : "Die Wiedergabe folgt den Aufnahmezeitpunkten und stoppt am letzten Bild."}</Hint>
  </div>;
}
