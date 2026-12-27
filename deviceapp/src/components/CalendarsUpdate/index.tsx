import { CalendarWebhookContext } from "./context";
import { useEffect, useState, type ReactNode } from "react";

interface CalendarWebhookProviderProps {
  children: ReactNode;
}

const CALENDAR_REFRESH_INTERVAL_MS = 60_000;

export const CalendarWebhookProvider = ({
  children,
}: CalendarWebhookProviderProps) => {
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setRefreshVersion((current) => current + 1);
    }, CALENDAR_REFRESH_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <CalendarWebhookContext.Provider value={{ refreshVersion }}>
      {children}
    </CalendarWebhookContext.Provider>
  );
};
