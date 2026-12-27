import { useRef } from "react";
import { useDeviceActions, type DeviceActions } from "@/lib/deviceKeyboard";

// Bind a collection's semantic actions without adding invisible tab stops.
// A disabled direction remains reserved at the boundary of the collection.
export function DeviceShortcuts(actions: DeviceActions) {
  const ref = useRef<HTMLSpanElement>(null);
  useDeviceActions(ref, actions);
  return <span hidden ref={ref} data-device-keys={Object.keys(actions).join(" ")} />;
}
