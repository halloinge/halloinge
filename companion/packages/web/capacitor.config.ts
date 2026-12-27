import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: process.env.REACT_APP_IDENTIFIER_IOS || "com.halloinge.companion",
  appName: process.env.APP_NAME || "Hallo Inge",
  webDir: "dist",
  bundledWebRuntime: false,
  // The HTTP bridge carries credentials. Never write bridge payloads to device logs.
  loggingBehavior: "none",
  ios: {
    includePlugins: [
      "@capacitor-community/bluetooth-le",
      "@capacitor-community/fcm",
      "@capacitor/app",
      "@capacitor/browser",
      "@capacitor/device",
      "@capacitor/keyboard",
      "@capacitor/push-notifications",
      "@capacitor/splash-screen",
      "@capacitor/status-bar",
    ],
  },
  server: {
    cleartext: true,
  },
  hooks: {
    "capacitor:sync:after": "node ./scripts/update_ios_deployment.cjs",
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    SplashScreen: {
      backgroundColor: "#0076FF",
      androidScaleType: "CENTER_CROP",
    },
    Keyboard: {
      resizeOnFullScreen: true,
    },
    BluetoothLe: {
      displayStrings: {
        scanning: "Wähle das Gerät epd-...",
        cancel: "Abbrechen",
        availableDevices: "Verfügbare Geräte",
        noDeviceFound: "Kein Gerät gefunden",
      },
    },
  },
};

export default config;
