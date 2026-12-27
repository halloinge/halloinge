import { lazy, type ComponentType } from "react";
import {
  type TablerIcon,
  IconApps,
  IconBluetooth,
  IconDeviceTv,
  IconChefHat,
  IconBus,
  IconListDetails,
  IconToolsKitchen2,
  IconBook,
  IconBrandYoutube,
  IconCalendarWeek,
  IconCamera,
  IconCapsule,
  IconClock,
  IconDashboard,
  IconDeviceDesktop,
  IconHome,
  IconKeyboard,
  IconLayoutGrid,
  IconLibraryPhoto,
  IconMicrophone,
  IconMusic,
  IconNews,
  IconPhone,
  IconPills,
  IconPlayerPlay,
  IconPuzzle,
  IconRadio,
  IconSearch,
  IconShieldExclamation,
  IconShoe,
  IconSunHigh,
  IconSunWind,
  IconTable,
  IconUserHeart,
  IconVolume,
  IconWalk,
  IconWifi,
} from "@tabler/icons-react";

export const appGroups = [
  { id: "appearance", name: "Display & controls" },
  { id: "daily-life", name: "Daily life & orientation" },
  { id: "health", name: "Health & care" },
  { id: "communication", name: "Family & communication" },
  { id: "entertainment", name: "Media & entertainment" },
  { id: "device", name: "Device & connections" },
  { id: "advanced", name: "Advanced features" },
] as const;

export type AppContext = {
  patient: { id: string; meta?: { firstName?: string; lastName?: string } };
  organization: string;
};

type CompanionModule = {
  id: string;
  name: string;
  icon: TablerIcon;
  group: (typeof appGroups)[number]["id"];
  description: string;
  features: readonly string[];
  Panel: ComponentType<AppContext>;
};

const EverydaySettings = lazy(() => import("./components/EverydaySettings"));
const Diagnostics = lazy(() => import("./components/DeviceDiagnostics"));
const Wellbeing = lazy(() => import("./components/WellbeingContentSettings"));
const MenuVisibility = lazy(() => import("./components/AppPlaceholder"));

// Only bundled modules can register React code. Imported packages are data
// for the Marketplace host and never supply a module name or an import path.
export const apps = [
  {
    id: "tv-guide", name: "Fernsehprogramm", icon: IconDeviceTv, group: "entertainment",
    description: "Lieblingssender und Sendungserinnerungen",
    features: ["Lieblingssender und Sendungserinnerungen"],
    Panel: (props) => <EverydaySettings {...props} section="channels" />,
  },
  {
    id: "kitchen", name: "Küchenhilfe", icon: IconChefHat, group: "daily-life",
    description: "Rezepte mit Fotos, Vorlesen und Küchenuhr",
    features: ["Rezepte mit Fotos, Vorlesen und Küchenuhr"],
    Panel: (props) => <EverydaySettings {...props} section="recipes" />,
  },
  {
    id: "departures", name: "Abfahrtsmonitor", icon: IconBus, group: "daily-life",
    description: "Haltestelle für Bus und Bahn auswählen",
    features: ["Haltestelle für Bus und Bahn auswählen"],
    Panel: (props) => <EverydaySettings {...props} section="stop" />,
  },
  {
    id: "instructions", name: "Meine Anleitungen", icon: IconListDetails, group: "daily-life",
    description: "Eigene Schritt-für-Schritt-Anleitungen mit Fotos",
    features: ["Eigene Schritt-für-Schritt-Anleitungen mit Fotos"],
    Panel: (props) => <EverydaySettings {...props} section="guides" />,
  },
  {
    id: "meal-plan", name: "Speiseplan", icon: IconToolsKitchen2, group: "daily-life",
    description: "Speiseplan einer Einrichtung abonnieren",
    features: ["Speiseplan einer Einrichtung abonnieren"],
    Panel: (props) => <EverydaySettings {...props} section="facility" />,
  },

  {
    id: "marketplace", name: "App-Store", icon: IconApps, group: "appearance",
    description: "Apps entdecken, installieren und verwalten",
    features: ["Einkaufsliste", "Erzählkarten", "Community", "GitHub", "Docker", "Private Apps importieren", "Berechtigungen"],
    Panel: lazy(() => import("./components/Marketplace")),
  },
  {
    id: "main-menu", name: "Hauptmenü", icon: IconLayoutGrid, group: "appearance",
    description: "Apps anzeigen und anordnen",
    features: ["Apps einblenden und ausblenden", "Reihenfolge und Anordnung", "Symbole und Icons"],
    Panel: lazy(() => import("./components/MainMenuSettings")),
  },
  {
    id: "home-screen", name: "Startbildschirm", icon: IconHome, group: "appearance",
    description: "Startansicht und Hinweise gestalten",
    features: ["Uhrzeit und Datum", "Wetter anzeigen", "Hinweise und Mitteilungen", "Überschrift und Text"],
    Panel: lazy(() => import("./components/HomeScreenSettings")),
  },
  {
    id: "audio", name: "Ton & Mikrofon", icon: IconVolume, group: "device",
    description: "Lautstärke, Tonausgabe und Mikrofon",
    features: ["Ton & Mikrofon", "Audioausgabe", "Interne Lautsprecher", "Lautstärke", "Mikrofon", "Audiotest", "Kamera & Audio"],
    Panel: lazy(() => import("./components/DevicesSettings")),
  },
  {
    id: "bluetooth", name: "Bluetooth", icon: IconBluetooth, group: "device",
    description: "Puck.js und Lautsprecher verbinden",
    features: ["Puck.js", "Puck", "Bewegungssensor", "Taste", "Bluetooth-Lautsprecher suchen, verbinden und trennen", "Zubehör", "Geräte koppeln", "Batterie", "Sensor testen"],
    Panel: lazy(() => import("./components/BluetoothSettings")),
  },
  {
    id: "display", name: "Bildschirm & Kamera", icon: IconDeviceDesktop, group: "device",
    description: "Bildschirmhelligkeit und Kamera auswählen",
    features: ["Bildschirmhelligkeit", "Display heller oder dunkler stellen", "Kamera auswählen", "Webcam"],
    Panel: lazy(() => import("./components/DisplaySettings")),
  },
  {
    id: "network", name: "Internet & Verbindungen", icon: IconWifi, group: "device",
    description: "WLAN, Mobilfunk und Internetverbindung",
    features: ["Internet", "WLAN", "Netzwerk", "Mobilfunk und SIM", "Verbindungsstatus"],
    Panel: ({ patient }) => <Diagnostics patient={patient} section="network" />,
  },
  {
    id: "controller", name: "Bedienung", icon: IconKeyboard, group: "device",
    description: "Fernbedienung und Tasten einrichten",
    features: ["Fernbedienung und Tastenbelegung", "Controller testen", "Antippen und Doppeltipp", "Animationen reduzieren", "Wartungsmodus am Gerät"],
    Panel: lazy(() => import("./components/ControllerSettings")),
  },
  {
    id: "home-assistant", name: "Smart Home", icon: IconHome, group: "device",
    description: "Smart Home öffnen und Fernzugriff einrichten",
    features: ["Smart Home", "Fernzugriff", "Dashboards", "Automationen", "Integrationen"],
    Panel: lazy(() => import("./components/HomeAssistantSettings")),
  },
  {
    id: "diagnostics", name: "Status & Wartung", icon: IconDashboard, group: "device",
    description: "Akku, Leistung und Gerätestatus prüfen",
    features: ["Akku und Batterie", "Gerätediagnose", "Leistung", "Arbeitsspeicher", "Wartung"],
    Panel: Diagnostics,
  },
  {
    id: "ai-models", name: "KI-Modelle", icon: IconCamera, group: "advanced",
    description: "Modelle für Bildanalyse und Texterkennung auswählen",
    features: ["GPT-6 Astra", "KI-Modell auswählen", "Bildanalyse", "Packungserkennung", "Texterkennung und OCR"],
    Panel: lazy(() => import("./components/AnalysisModelSettings")),
  },
  {
    id: "assistant", name: "Sprachassistent", icon: IconMicrophone, group: "communication",
    description: "Stimme und Gespräche einstellen",
    features: ["Sprachchat", "Dialog- und Steuerungsmodell", "Spracherkennung", "Stimme und Sprechgeschwindigkeit", "Dialog-Prompt"],
    Panel: lazy(() => import("./components/VoiceAssistantSettings")),
  },
  {
    id: "scenarios", name: "Szenarien", icon: IconPlayerPlay, group: "advanced",
    description: "Abläufe starten und verfolgen",
    features: ["Szenario starten und stoppen", "Ablauf und Chat", "Pipeline-Protokoll"],
    Panel: lazy(() => import("./components/ScenarioSettings")),
  },
  {
    id: "medication-intake", name: "Medikamenteneinnahme", icon: IconCapsule, group: "health",
    description: "Einnahmeerkennung und Rückmeldungen",
    features: ["Einnahmeerkennung aktivieren und testen", "Einnahmezeiten und Rückmeldungen", "Kamera und KI-Verifikation", "Erkennungsergebnisse und Gesprächsverlauf", "Laufprotokoll und Kosten"],
    Panel: lazy(() => import("./components/MedicationIntakeDetection")),
  },
  {
    id: "medication-plan", name: "Medikationsplan", icon: IconPills, group: "health",
    description: "Medikamente, Dosierung und Einnahmezeiten",
    features: ["Medikamente und Dosierung", "Einnahmeplan und Einnahmezeiten", "ANABOX"],
    Panel: lazy(() => import("./components/AnaboxMedicationPlan")),
  },
  {
    id: "weather", name: "Wetter", icon: IconSunWind, group: "daily-life",
    description: "Ort für die Wetteranzeige festlegen",
    features: ["Standort und Ort", "Was ziehe ich an?", "Kleidung"],
    Panel: lazy(() => import("./components/WeatherSettings")),
  },
  {
    id: "official-warnings", name: "Amtliche Warnungen", icon: IconShieldExclamation, group: "daily-life",
    description: "Warngebiet und Warnstufe einstellen",
    features: ["Warngebiet und Postleitzahl", "Mindestwarnstufe", "Gefahren und Unwetterwarnungen"],
    Panel: lazy(() => import("./components/OfficialWarningsSettings")),
  },
  {
    id: "playback", name: "Wiedergabe", icon: IconVolume, group: "entertainment",
    description: "Lautstärke und Wiedergabe steuern",
    features: ["Lautstärke", "Stummschalten", "Musik pausieren und fortsetzen"],
    Panel: lazy(() => import("./components/PlaybackSettings")),
  },
  {
    id: "radio", name: "Radio", icon: IconRadio, group: "entertainment",
    description: "Radiosender suchen und freigeben",
    features: ["Radiosender suchen und freigeben", "Favoriten"],
    Panel: lazy(() => import("./components/RadioSettings")),
  },
  {
    id: "news", name: "Nachrichten", icon: IconNews, group: "entertainment",
    description: "Nachrichtenquellen auswählen",
    features: ["Nachrichtenquellen", "Eigene RSS-Quelle und Feed", "Quellen entfernen"],
    Panel: lazy(() => import("./components/NewsSettings")),
  },
  {
    id: "spotify", name: "Spotify", icon: IconMusic, group: "entertainment",
    description: "Musik und Playlists freigeben",
    features: ["Musik und Playlists freigeben", "Wiedergabelisten"],
    Panel: lazy(() => import("./components/SpotifySettings")),
  },
  {
    id: "youtube", name: "YouTube", icon: IconBrandYoutube, group: "entertainment",
    description: "Videos und Playlists freigeben",
    features: ["Videos und Filme", "Playlists freigeben", "Wiedergabelisten"],
    Panel: lazy(() => import("./components/YouTubeSettings")),
  },
  {
    id: "calendar", name: "Kalender", icon: IconCalendarWeek, group: "daily-life",
    description: "Termine und Erinnerungen verwalten",
    features: ["Termine erstellen und bearbeiten", "Erinnerungen", "Öffentlichen Kalender anbinden", "ICS und Kalender-Abonnement"],
    Panel: lazy(() => import("./components/CalendarSettings")),
  },
  {
    id: "providers", name: "Meine Versorger", icon: IconUserHeart, group: "health",
    description: "Ärzte, Apotheke und Pflegekontakte",
    features: ["Ärzte und Apotheke", "Pflegedienst", "Kontaktdaten und Telefonnummer", "Adresse und Farbe"],
    Panel: lazy(() => import("./components/ProvidersSettings")),
  },
  {
    id: "daily-routines", name: "Check-ins & Routinen", icon: IconSunHigh, group: "daily-life",
    description: "Check-ins und Erinnerungen planen",
    features: ["Check-ins und Wohlbefinden", "Routinen und Erinnerungen planen", "Uhrzeit und Wochentage", "Antworten", "Später erinnern"],
    Panel: lazy(() => import("./components/DailyRoutinesSettings")),
  },
  {
    id: "activation", name: "Aktivierung", icon: IconPuzzle, group: "entertainment",
    description: "Denkspiele und Aktivierungsimpulse",
    features: ["Denkspiele und Gedächtnistraining", "Wahrnehmung und Kreativität", "Aktivierungsimpulse und Schritte"],
    Panel: (props) => <Wellbeing {...props} kind="activation" />,
  },
  {
    id: "movement", name: "Bewegung", icon: IconWalk, group: "health",
    description: "Bewegungsübungen und Ansagen einstellen",
    features: ["Bewegungsübungen und Training", "Hintergrund-Beat und Musik", "Erfolgstöne und Sterne", "Sprachansagen", "KI-Stimme und Sprechgeschwindigkeit"],
    Panel: lazy(() => import("./components/MovementCoachSettings")),
  },
  {
    id: "gait", name: "Ganganalyse", icon: IconShoe, group: "health",
    description: "Gang aufnehmen und auswerten",
    features: ["Kameraaufnahme und Aufnahmezeit", "Kameraansicht", "Gehstrecke und Ganggeschwindigkeit", "Auswertung"],
    Panel: lazy(() => import("./components/GaitSettings")),
  },
  {
    id: "biography", name: "Biografiearbeit", icon: IconBook, group: "entertainment",
    description: "Erinnerungen und Gesprächsimpulse",
    features: ["Erinnern und Erzählen", "Gesprächsimpulse und Fragen", "Kindheit und Familie", "Beruf und persönliche Themen"],
    Panel: (props) => <Wellbeing {...props} kind="biography" />,
  },
  {
    id: "documents", name: "Dokumente & Scans", icon: IconBook, group: "communication",
    description: "Dokumente scannen und Texte bearbeiten",
    features: ["Scannen und Dokumente", "Texterkennung und OCR", "Erkannten Text bearbeiten", "Titel ändern"],
    Panel: lazy(() => import("./components/DocumentSettings")),
  },
  {
    id: "photos", name: "Fotoalbum", icon: IconLibraryPhoto, group: "communication",
    description: "Fotos und Sprachnachrichten teilen",
    features: ["Fotos und Bilder hochladen", "Sprachnachrichten aufnehmen", "Diashow", "Auf dem Startbildschirm anzeigen"],
    Panel: lazy(() => import("./components/PhotoSettings")),
  },
  {
    id: "picture-quiz", name: "Bilderquiz", icon: IconLibraryPhoto, group: "entertainment",
    description: "Bilderrätsel und Antworten gestalten",
    features: ["Bilderrätsel", "Eigene Bilder und Antworten"],
    Panel: lazy(() => import("./components/PictureQuizSettings")),
  },
  {
    id: "sudoku", name: "Sudoku", icon: IconTable, group: "entertainment",
    description: "Zahlenrätsel für das Gerät",
    features: ["Zahlenrätsel"],
    Panel: (props) => <MenuVisibility {...props} name="Sudoku" />,
  },
  {
    id: "photo-hunt", name: "Foto-Schatzsuche", icon: IconSearch, group: "entertainment",
    description: "Fotoaufgaben und Motive festlegen",
    features: ["Fotoaufgaben und Motive", "Schatzsuche"],
    Panel: lazy(() => import("components/PhotoTreasureHunt/PhotoHuntSettings")),
  },
  {
    id: "call", name: "Anrufen", icon: IconPhone, group: "communication",
    description: "Anrufkontakte und Telefonie einrichten",
    features: ["Telefonkontakte freigeben", "Telefonnummer", "Twilio-Telefonie", "Videoanruf", "Kamera und Audio"],
    Panel: lazy(() => import("./components/CallSettings")),
  },
  {
    id: "clock", name: "Uhr", icon: IconClock, group: "daily-life",
    description: "Zeitzone und Uhrzeit einstellen",
    features: ["Zeitzone und Uhrzeit"],
    Panel: lazy(() => import("./components/ClockSettings")),
  },
] as const satisfies readonly CompanionModule[];

export type AppId = (typeof apps)[number]["id"];
