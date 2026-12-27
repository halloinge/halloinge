import type { ReactNode } from "react";
import { configuredAddressMode } from "@/lib/deviceAddress";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { DeviceAddressContext } from "./context";

export function DeviceAddressProvider({ children }: { children: ReactNode }) {
  const { data } = useGetDeviceSettingsQuery();
  return (
    <DeviceAddressContext.Provider value={configuredAddressMode(data?.deviceUi?.addressMode)}>
      {children}
    </DeviceAddressContext.Provider>
  );
}

