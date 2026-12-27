import { useKeyboardNavigation } from "./deviceKeyboard";
import { useMemo } from "react";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { configuredControllerSettings } from "@/lib/controllerInput";

export function useExternalControllerEnabled() {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();

  return useMemo(
    () => configuredControllerSettings(deviceSettings?.controller).enabled,
    [deviceSettings?.controller],
  );
}

// Keyboard input is always available, even on a touch-only installation.
export function useSelectionNavigation() {
  const hardware = useExternalControllerEnabled();
  const keyboard = useKeyboardNavigation();
  return hardware || keyboard;
}
