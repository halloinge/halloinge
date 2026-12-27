import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type LiveDeviceState = {
  online: boolean;
  state: Record<string, unknown> | null;
  changedAt: string;
};

type LiveDeviceUpdate = {
  deviceId: string;
  online?: boolean;
  state?: Record<string, unknown> | null;
  changedAt?: string;
};

const deviceLive = createSlice({
  name: "deviceLive",
  initialState: {} as Record<string, LiveDeviceState>,
  reducers: {
    deviceLiveUpdated: (state, action: PayloadAction<LiveDeviceUpdate>) => {
      const { deviceId, ...update } = action.payload;
      const current = state[deviceId];
      state[deviceId] = {
        online: update.online ?? current?.online ?? false,
        state:
          update.state === undefined ? current?.state || null : update.state,
        changedAt: update.changedAt || new Date().toISOString(),
      };
    },
  },
});

export const { deviceLiveUpdated } = deviceLive.actions;
export default deviceLive.reducer;
