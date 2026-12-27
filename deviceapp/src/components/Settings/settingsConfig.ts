import {
  IconBell,
  IconBrain,
  IconCamera,
  IconEdit,
  IconLock,
  IconMicrophone,
  IconMoodSmile,
  IconPhoto,
  IconWorld,
  IconSettings,
  IconUser,
  IconVideo,
  IconWifi,
} from "@tabler/icons-react";
export {
  normalizeNetworks,
  type WifiNetwork,
} from "@/lib/wifiNetworks";

export type SettingsDetailSection =
  | "wifi"
  | "remote"
  | "pin"
  | "baseprompt"
  | "voicechat"
  | "videocall"
  | "system"
  | "deviceinfo"
  | "camera"
  | "video-recorder"
  | "notifications"
  | "smilie"
  | "imageanalysis"
  | "deepairesults"
  | "paperlesspaper";

export type SettingsView = "menu" | SettingsDetailSection;

export const VIDEO_RECORDER_ENABLED = import.meta.env.DEV;

export type KeyboardField = "ssid" | "identity" | "passphrase" | "prompt";

export type StatusState = {
  kind: "idle" | "loading" | "success" | "error";
  message: string;
};

export const SETTINGS_ITEMS: Array<{
  id: SettingsDetailSection;
  label: string;
  detail: string;
}> = [
  {
    id: "wifi",
    label: "WLAN",
    detail: "Netzwerk verbinden",
  },
  {
    id: "remote",
    label: "Fernzugriff",
    detail: "Handy verbinden oder Fernzugriff ändern",
  },
  {
    id: "pin",
    label: "Geräte-PIN",
    detail: "Einstellungen mit einer PIN schützen",
  },
  {
    id: "baseprompt",
    label: "Baseprompt",
    detail: "Anpassung des Baseprompts für die KI",
  },
  {
    id: "voicechat",
    label: "Sprach-Chat",
    detail: "Einstellungen für den Sprach-Chat",
  },
  {
    id: "videocall",
    label: "Videoanrufe",
    detail: "Automatische Annahme konfigurieren",
  },
  {
    id: "system",
    label: "System & Widgets",
    detail: "Steuere globale Systemfunktionen und Widget-Anzeige",
  },
  {
    id: "deviceinfo",
    label: "Geräte & Nutzer",
    detail: "Patient-, Nutzer- und Geräteinformationen anzeigen",
  },
  {
    id: "camera",
    label: "Kamera & Audio",
    detail: "Kamera und Audiogeräte auswählen, Mikrofon testen",
  },
  ...(VIDEO_RECORDER_ENABLED
    ? [
        {
          id: "video-recorder" as const,
          label: "Testvideos",
          detail: "Webcam-Videos für Szenariotests aufnehmen",
        },
      ]
    : []),
  {
    id: "notifications",
    label: "Notifications",
    detail: "UX Preview der Benachrichtigungs-Screens",
  },
  {
    id: "smilie",
    label: "Smilie configuration",
    detail: "Gesichtsausdruck und Animation einstellen",
  },
  {
    id: "imageanalysis",
    label: "Bildanalyse",
    detail: "Einstellungen und Auswertung der Bildanalyse",
  },
  {
    id: "deepairesults",
    label: "Deep AI Ergebnisse",
    detail: "Auswertung der Ergebnisse der Deep AI für Bilder",
  },
  {
    id: "paperlesspaper",
    label: "paperlesspaper",
    detail: "Szenario Bilder anzeigen",
  },
];

export function settingsIcon(section: SettingsDetailSection) {
  if (section === "wifi") return IconWifi;
  if (section === "remote") return IconWorld;
  if (section === "pin") return IconLock;
  if (section === "voicechat") return IconMicrophone;
  if (section === "videocall") return IconVideo;
  if (section === "system") return IconSettings;
  if (section === "deviceinfo") return IconUser;
  if (section === "camera") return IconCamera;
  if (section === "video-recorder") return IconVideo;
  if (section === "notifications") return IconBell;
  if (section === "smilie") return IconMoodSmile;
  if (section === "imageanalysis") return IconPhoto;
  if (section === "deepairesults") return IconBrain;
  if (section === "paperlesspaper") return IconPhoto;
  return IconEdit;
}
