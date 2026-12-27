import { createContext, useCallback, useContext } from "react";
import { deviceText, type AddressMode } from "../../lib/deviceAddress";

export const DeviceAddressContext = createContext<AddressMode>("formal");

export function useDeviceAddressMode() {
  return useContext(DeviceAddressContext);
}

export function useDeviceText() {
  const mode = useDeviceAddressMode();
  return useCallback((text: string) => deviceText(text, mode), [mode]);
}
