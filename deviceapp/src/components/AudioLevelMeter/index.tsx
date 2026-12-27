import styles from "./audioLevelMeter.module.scss";
export default function AudioLevelMeter({
  level,
  label = "Mikrofonpegel",
}: {
  level: number;
  label?: string;
}) {
  return (
    <label className={styles.meter}>
      <span>{label}</span>
      <meter min={0} max={1} value={level} aria-label={label} />
    </label>
  );
}
