import { createContext } from "react";

interface WebhookContextValue {
  refreshVersion: number;
}

export const CalendarWebhookContext = createContext<WebhookContextValue>({
  refreshVersion: 0,
});
