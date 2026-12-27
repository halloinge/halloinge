import { useEffect, useState } from "react";
import AudioLevelMeter from "../AudioLevelMeter";
import { practiceMeter } from "./practiceMeter";
import styles from "./videoCall.module.scss";

/** Show local activity only. The microphone is never looped back or recorded. */
export function PracticeAudio({ stream }: { stream: MediaStream }) {
  const [level, setLevel] = useState<number | null>();
  useEffect(() => practiceMeter(stream, setLevel), [stream]);
  return <section className={styles.practiceInfo}>
    <strong>Übungsanruf · Niemand hört mit</strong>
    {level === undefined ? <p>Mikrofon wird geprüft.</p> :
      level === null ? <p>Der Mikrofontest ist gerade nicht möglich. Bitte auflegen und erneut versuchen.</p> :
      <AudioLevelMeter level={level} label="Beim Sprechen bewegt sich der Balken." />}
    <p>Zum Beenden „Auflegen“ wählen.</p>
  </section>;
}
