const EMPTY_RUNTIME_CONFIG: AvatarMedikiRuntimeConfig = Object.freeze({
  authMode: "memo-api-key",
  memoWssUrl: "",
  deviceId: "",
  avatarMedikiDeviceId: "",
  calendarId: "",
  webRtcIceServers: "",
  companionApiUrl: "",
  companionDeviceSocketUrl: "",
  weatherLocation: "",
});

export const runtimeConfig: AvatarMedikiRuntimeConfig = Object.freeze({
  ...EMPTY_RUNTIME_CONFIG,
  ...window.__AVATARMEDIKI_CONFIG__,
});
