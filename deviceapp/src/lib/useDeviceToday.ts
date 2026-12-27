import { useEffect, useMemo, useState } from "react";
import { deviceDateKey } from "./deviceDate";

/** Re-evaluate midnight and resume in the selected zone, including 23/25-hour days. */
export function useDeviceToday(timeZone: string) {
  const [now, setNow] = useState(() => new Date());
  const key = deviceDateKey(now, timeZone);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const id = window.setInterval(refresh, 1000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return useMemo(() => new Date(`${key}T00:00:00Z`), [key]);
}
