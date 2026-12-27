import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRegisterActiveAppControls } from "../DeviceControl";
import AnalogClock from "./AnalogClock";
import analogStyles from "./analogClock.module.scss";
import styles from "./mainMenu.module.scss";

export default function ClockApp() {
  const [now, setNow] = useState<Date | null>(null);
  const { timeZone } = useAppTimeZone();
  const { data } = useGetDeviceSettingsQuery();
  const settings = data?.clock;
  const showSeconds = settings?.showSeconds !== false;
  const showDate = settings?.showDate !== false;
  const showWeekday = settings?.showWeekday !== false;
  const numericDate = settings?.dateFormat === "numeric";
  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
        second: showSeconds ? "2-digit" : undefined,
        hour12: false,
        timeZone,
      }),
    [timeZone, showSeconds],
  );
  const stateTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone,
      }),
    [timeZone],
  );
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("de-DE", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone,
      }),
    [timeZone],
  );
  const displayDateFormatter = useMemo(
    () => new Intl.DateTimeFormat("de-DE", {
      day: "2-digit",
      month: numericDate ? "2-digit" : "long",
      year: "numeric",
      timeZone,
    }),
    [numericDate, timeZone],
  );
  const weekdayFormatter = useMemo(
    () => new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone }),
    [timeZone],
  );
  const minuteKey = now
    ? Math.floor(now.getTime() / 60_000)
    : null;

  const getClockState = useCallback(
    () => ({
      status: now ? "ready" : "loading",
      time: now ? stateTimeFormatter.format(now) : null,
      date: now ? dateFormatter.format(now) : null,
    }),
    // Der Sekunden-Takt soll den Sprachkontext nicht jede Sekunde neu senden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dateFormatter, minuteKey, stateTimeFormatter],
  );

  useRegisterActiveAppControls({
    id: "clock",
    label: "Uhr",
    getState: getClockState,
  });

  useEffect(() => {
    setNow(new Date());
    const interval = window.setInterval(() => setNow(new Date()), 1000);

    return () => window.clearInterval(interval);
  }, []);

  if (!now) {
    return <main className={styles.clockApp} aria-label="Uhr" />;
  }

  return (
    <main
      className={`${styles.clockApp} ${settings?.displayMode === "analog" ? analogStyles.layout : ""}`}
      aria-label="Uhr"
      data-size={settings?.textSize ?? "extra-large"}
      data-seconds={showSeconds}
    >
      {settings?.displayMode === "analog" ? (
        <AnalogClock
          now={now}
          timeZone={timeZone}
          showSeconds={showSeconds}
          label={timeFormatter.format(now)}
        />
      ) : (
        <time className={styles.clockTime} dateTime={now.toISOString()}>
          {timeFormatter.format(now)}
        </time>
      )}
      {(showWeekday || showDate) && (
        <time className={styles.clockDate} dateTime={now.toISOString()}>
          {showWeekday && <span>{weekdayFormatter.format(now)}</span>}
          {showDate && <span>{displayDateFormatter.format(now)}</span>}
        </time>
      )}
    </main>
  );
}
