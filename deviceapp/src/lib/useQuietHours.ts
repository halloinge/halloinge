import { createContext, useEffect, useState } from "react";
import { isQuietTime, type QuietHours } from "./quietHours";

export const QuietHoursContext = createContext(false);

export function useQuietHours(hours: QuietHours | undefined, timeZone: string) {
  const [quiet, setQuiet] = useState(() => isQuietTime(hours, new Date(), timeZone));
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      setQuiet(isQuietTime(hours, new Date(), timeZone));
      if (hours) timer = window.setTimeout(update, 60_000 - (Date.now() % 60_000));
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [hours, timeZone]);
  return quiet;
}
