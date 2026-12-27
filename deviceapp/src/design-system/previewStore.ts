import { configureStore } from "@reduxjs/toolkit";
import { DEFAULT_CONTROLLER_SETTINGS } from "@/lib/controllerInput";
import { deviceSettingsApi } from "@/store/deviceSettingsApi";

// The real cards and navigation subscribe to controller preferences. Keep a
// local subscription active even when the current example has no controls.
export const previewStore = configureStore({
  reducer: { [deviceSettingsApi.reducerPath]: deviceSettingsApi.reducer },
  middleware: (getDefault) => getDefault().concat(deviceSettingsApi.middleware),
});
previewStore.dispatch(
  deviceSettingsApi.util.upsertQueryEntries([
    {
      endpointName: "getDeviceSettings",
      arg: undefined,
      value: {
        controller: { ...DEFAULT_CONTROLLER_SETTINGS, enabled: true },
        calendar: { entries: [] },
        dailyRoutines: { entries: [] },
        weather: { location: null },
      },
    },
  ]),
);
previewStore.dispatch(deviceSettingsApi.endpoints.getDeviceSettings.initiate());
