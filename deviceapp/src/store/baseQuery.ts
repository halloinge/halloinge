// In your store configuration
import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import { aiApi } from "./aiApi";
import { calendarApi } from "./calendarApi";
import { deviceSettingsApi } from "./deviceSettingsApi";

export const store = configureStore({
  reducer: {
    // ...existing reducers
    [aiApi.reducerPath]: aiApi.reducer,
    [calendarApi.reducerPath]: calendarApi.reducer,
    [deviceSettingsApi.reducerPath]: deviceSettingsApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      aiApi.middleware,
      calendarApi.middleware,
      deviceSettingsApi.middleware,
    ),
});

setupListeners(store.dispatch);
