import { useMemo } from "react";
import styles from "./analogClock.module.scss";

export default function AnalogClock({ now, timeZone, showSeconds, label }: {
  now: Date;
  timeZone: string;
  showSeconds: boolean;
  label: string;
}) {
  const formatter = useMemo(() => new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone,
  }), [timeZone]);
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const second = Number(parts.find((part) => part.type === "second")?.value ?? 0);

  return (
    <svg className={styles.face} viewBox="0 0 320 320" role="img" aria-label={`Uhrzeit: ${label}`}>
      <circle cx="160" cy="160" r="155" className={styles.rim} />
      {Array.from({ length: 60 }, (_, index) => (
        <line key={index} x1="160" y1="12" x2="160" y2={index % 5 === 0 ? 25 : 18}
          transform={`rotate(${index * 6} 160 160)`} className={styles.tick}
          strokeWidth={index % 5 === 0 ? 3 : 1} />
      ))}
      {Array.from({ length: 12 }, (_, index) => {
        const number = index + 1;
        const angle = number * Math.PI / 6;
        return <text key={number} x={160 + Math.sin(angle) * 115} y={160 - Math.cos(angle) * 115}
          textAnchor="middle" dominantBaseline="central" className={styles.number}>{number}</text>;
      })}
      <line x1="160" y1="166" x2="160" y2="88" className={styles.hand} strokeWidth="10"
        transform={`rotate(${(hour % 12) * 30 + minute / 2} 160 160)`} />
      <line x1="160" y1="168" x2="160" y2="57" className={styles.hand} strokeWidth="6"
        transform={`rotate(${minute * 6 + (showSeconds ? second / 10 : 0)} 160 160)`} />
      {showSeconds && <line x1="160" y1="180" x2="160" y2="38" className={styles.secondHand}
        transform={`rotate(${second * 6} 160 160)`} />}
      <circle cx="160" cy="160" r="7" fill="currentColor" />
    </svg>
  );
}
