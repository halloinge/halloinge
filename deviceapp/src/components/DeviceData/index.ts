import { createContext } from "react";

export interface DeviceEvent {
  k: string;
  timestamp?: string;
  payload?: unknown;
}

// A dispenser integration can supply events through the context. Without a
// connected source the scanner must never synthesize an intake event.
export const DeviceDataContext = createContext<{ latestEvent: DeviceEvent | null }>({
  latestEvent: null,
});
