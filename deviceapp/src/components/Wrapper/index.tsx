import AssignmentGuard from "../DevicePairing/AssignmentGuard";
import { pairedDeviceHeaders } from "../../lib/devicePairing";
import { homeKiosk, homeSettings, redeemMaintenance } from "@/lib/homeSetup";
import React, {
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  GlobalProvider,
  useGlobal,
  type VoiceChatController,
} from "./GlobalProvider";
import { CalendarWebhookProvider } from "../CalendarsUpdate";
import Notifications from "../Notifications/Notifications";
import EverydayReminders from "../Everyday/Reminders";
import CalendarReminderScheduler from "../CalendarReminderScheduler";
import DailyRoutineScheduler from "../DailyRoutineScheduler";
import IdleScreen from "../IdleScreen";
import ScreenPower from "../ScreenPower";
import { usageAccess, viewer } from "@/lib/usageAccess";
import { readCounts } from "@/lib/assistantDays";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { QuietHoursContext, useQuietHours } from "@/lib/useQuietHours";
import { store } from "@/store/baseQuery";
import { Provider } from "react-redux";
import styles from "./wrapper.module.scss";
import { stopHomeMenuAnimation, transitionHomeMenu } from "./homeMenuTransition";
import { DeviceShortcuts, AccessibleButton, DeferredScreen, PatientScreen, ScreenState } from "@/components/DeviceUI";
import {
  VIDEO_RECORDER_ENABLED,
  type SettingsView,
} from "../Settings/settingsConfig";
import LiveMedicationAudioChat, {
  type DeviceAssistantToolCall as RealtimeDeviceAssistantToolCall,
} from "../LiveMedicationAudioChat";
import { CONVERSATION_IDLE_MESSAGE } from "../LiveMedicationAudioChat/conversationInactivity";
import { appTarget, mainMenuPath, mainMenuViewFromPath, type MainMenuView } from "@/apps/routes";
import { persistentApps } from "@/apps/registry";
import { IconLayoutGrid, IconMicrophone } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  VideoCallOverlay,
  VideoCallProvider,
  useVideoCall,
} from "../VideoCall";
import { findCallContact } from "../VideoCall/contacts";
import DeviceVoiceAssistantPanel, {
  type DeviceVoiceAssistantStatus,
} from "../DeviceVoiceAssistant/DeviceVoiceAssistantPanel";
import {
  buildDeviceAssistantSystemPrompt,
  createDeviceAssistantRealtimeTools,
  createDeviceAssistantContext,
  DeviceAssistantToolArgumentError,
  formatWeatherSnapshot,
  navigationTarget,
  parseDeviceAssistantToolCall,
  shouldEndAssistantSessionForView,
  type NavigableViewId,
  viewFromPathname,
} from "../DeviceVoiceAssistant";
import {
  DeviceControlProvider,
  useDeviceControl,
  useRegisterActiveAppControls,
} from "../DeviceControl";
import CompanionBridge from "../CompanionBridge";
import ControllerInput from "../ControllerInput";
import OfficialWarnings from "../OfficialWarnings";
import HomeAssistantAlerts from "../HomeAssistantAlerts";
import { runtimeConfig } from "@/lib/runtimeConfig";
import type { PhotoHuntTaskId } from "../PhotoTreasureHunt/tasks";
import { SpotifyPlaybackProvider, useSpotifyPlayback } from "../Spotify";
import ButtonSounds from "../ButtonSounds";
import { getScreenBrightness, setScreenBrightness, subscribeToScreenBrightness } from "@/lib/brightnessControl";
import { spotifyStatus, type DeviceStatus } from "../DeviceVoiceAssistant/deviceStatus";
import automationCommands from "../../../electron/controlCommands.json";
import MusicVolumeSidebar from "../MusicVolumeSidebar";
import {
  youtubeParentPath,
  youtubeRouteFromPathname,
} from "@/app/menu/youtubeRoutes";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { DeviceAddressProvider } from "@/components/DeviceAddress";
import { configuredDeviceUiSettings } from "@/lib/deviceUi";
import { syncPowerButtonMode } from "@/lib/syncPowerButtonMode";
import { BookCardContext } from "@/lib/BookCardContext";
import { useNfcCards } from "@/lib/useNfcCards";
import { useSelectionSpeech } from "@/lib/selectionSpeech";
import { useAppAutoUpdate } from "@/lib/useAppAutoUpdate";
import {
  REDUCED_MOTION_ATTRIBUTE,
  useReducedMotion,
} from "@/lib/useReducedMotion";
import {
  enabledMainMenuItems,
  MAIN_MENU_APP_VOICE_VIEWS,
} from "../MainMenu/mainMenuApps";

const Settings = lazy(() => import("../Settings"));
const MainMenu = lazy(() => import("../MainMenu"));

const WEATHER_LOCATION_STORAGE_KEY = "avatarmediki.weather.location";
const DEFAULT_WEATHER_LOCATION =
  runtimeConfig.weatherLocation.trim() || "Leipzig";
const MAX_MAINTENANCE_MODE_MINUTES = 30;

function readWeatherLocation() {
  if (typeof window === "undefined") return DEFAULT_WEATHER_LOCATION;

  try {
    return (
      window.localStorage.getItem(WEATHER_LOCATION_STORAGE_KEY)?.trim() ||
      DEFAULT_WEATHER_LOCATION
    );
  } catch {
    return DEFAULT_WEATHER_LOCATION;
  }
}

function isEditableElement(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;

  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']"
    )
  );
}

function isTextEntryActive(event: KeyboardEvent) {
  return (
    event.composedPath().some((target) => isEditableElement(target)) ||
    isEditableElement(document.activeElement)
  );
}

function deviceAssistantStatus(
  controller: VoiceChatController
): DeviceVoiceAssistantStatus {
  if (controller.error) return "error";
  if (controller.isConnecting) return "connecting";
  if (controller.isSpeaking) return "user-speaking";
  if (controller.isWaiting) return "thinking";
  if (controller.isAssistantTurnActive) return "assistant-speaking";
  return "listening";
}

function settingsViewFromPath(pathname: string): SettingsView | null {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";

  if (normalizedPath === "/settings") {
    return "menu";
  }

  if (!normalizedPath.startsWith("/settings/")) {
    return null;
  }

  const section = normalizedPath.split("/")[2];
  if (
    section === "wifi" ||
    section === "remote" ||
    section === "pin" ||
    section === "baseprompt" ||
    section === "voicechat" ||
    section === "videocall" ||
    section === "system" ||
    section === "deviceinfo" ||
    section === "camera" ||
    (section === "video-recorder" && VIDEO_RECORDER_ENABLED) ||
    section === "notifications" ||
    section === "smilie" ||
    section === "imageanalysis" ||
    section === "deepairesults" ||
    section === "paperlesspaper"
  ) {
    return section;
  }

  return "menu";
}

function WrapperContent() {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const { timeZone } = useAppTimeZone();
  const quietHours = deviceSettings?.photoGallery?.quietHours;
  const quiet = useQuietHours(quietHours, timeZone);
  const [officialWarning, setOfficialWarning] = useState(false);
  const [homeAlert, setHomeAlert] = useState(false);
  const {
    activeIntakeTime,
    cameraActive,
    globalInfo,
    setGlobalInfo,
    todayEntries,
    voiceChatController,
    setVoiceChatController,
  } = useGlobal();
  const {
    callState,
    contacts: callContacts,
    refreshContacts,
    localStream,
    remoteStream,
    startCall,
    acceptCall,
    declineCall,
    hangUp,
    photoHuntMessage,
    musicMessage,
    wordGuessMessage,
    paintingMessage,
    sudokuMessage,
    restoreCall,
  } = useVideoCall();
  const {
    activeAppControls,
    volumeScope,
    changeVolume,
    executeActiveAppBack,
    executeActiveScreenTool,
    executeActiveAppAction,
    getActiveAppState,
    isMuted,
    playbackVolumePercent,
    mute,
    radioState,
    radioStations,
    selectedRadioStation,
    setVolume,
    startRadio,
    stopRadio,
    unmute,
    volumePercent,
  } = useDeviceControl();
  const spotify = useSpotifyPlayback();
  const [brightness, setBrightness] = useState<DeviceStatus["brightness"]>({ available: false, percent: null });
  useEffect(() => {
    let active = true;
    const update = (value: DeviceStatus["brightness"]) => { if (active) setBrightness({ available: value.available, percent: value.percent }); };
    void getScreenBrightness().then(update).catch(() => {});
    const unsubscribe = subscribeToScreenBrightness(update);
    return () => { active = false; unsubscribe(); };
  }, []);
  const [settingsView, setSettingsView] = useState<SettingsView | null>(null);
  const [kioskSettings, setKioskSettings] = useState<Awaited<ReturnType<typeof homeSettings>>>();
  // Don't mount the menu and start its queries during a settings handoff.
  const [openingSettings, setOpeningSettings] = useState(() =>
    homeKiosk && location.pathname === "/menu" && !!sessionStorage.getItem("inge.maintenance"),
  );
  const { reduceMotion: reduceMotionSetting, textSize, announceSelection } =
    configuredDeviceUiSettings(deviceSettings?.deviceUi);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-large-text", textSize === "large");
    return () => root.removeAttribute("data-large-text");
  }, [textSize]);
  const reducedMotion = useReducedMotion();
  const powerButtonMode = deviceSettings?.deviceUi?.powerButtonMode;
  useEffect(() => syncPowerButtonMode(
    powerButtonMode, window.avatarmedikiShell?.power,
  ), [powerButtonMode]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute(REDUCED_MOTION_ATTRIBUTE, reduceMotionSetting);
    return () => root.removeAttribute(REDUCED_MOTION_ATTRIBUTE);
  }, [reduceMotionSetting]);

  useEffect(() => {
    if (reducedMotion) stopHomeMenuAnimation();
  }, [reducedMotion]);

  const [mainMenuView, setMainMenuView] = useState<MainMenuView | null>(null);
  const [lastOpenedApp, setLastOpenedApp] = useState<string>();
  const [maintenanceModeExpiresAt, setMaintenanceModeExpiresAt] = useState<
    number | null
  >(null);
  const [currentPathname, setCurrentPathname] = useState(
    () => window.location.pathname,
  );
  const currentPathnameRef = useRef(currentPathname);
  const [livePhotoHuntTaskId, setLivePhotoHuntTaskId] =
    useState<PhotoHuntTaskId | null>(null);
  const [deviceAssistantOpen, setDeviceAssistantOpen] = useState(false);
  const [deviceAssistantMinimized, setDeviceAssistantMinimized] =
    useState(false);
  const [deviceAssistantStartedAt, setDeviceAssistantStartedAt] = useState(0);
  const countedSession = useRef(0);
  const usagePatient = deviceSettings?.assignedPatientId;
  useEffect(() => {
    if (!usagePatient) return;
    try {
      usageAccess(usagePatient, localStorage).keep((deviceSettings.call?.contacts ?? [])
        .filter(contact => contact.kind === "memo").map(contact => viewer(contact.id)));
    } catch { /* No access without local storage. */ }
  }, [usagePatient, deviceSettings]);
  useEffect(() => {
    if (!usagePatient) return;
    const prune = () => {
      try { readCounts(usagePatient, new Date(), timeZone); } catch { /* Optional local storage. */ }
    };
    prune();
    const timer = window.setInterval(prune, 3600000);
    return () => window.clearInterval(timer);
  }, [usagePatient, timeZone]);
  useEffect(() => {
    // Count once when the microphone actually starts, not on every turn or reconnect.
    if (!deviceAssistantOpen || !deviceAssistantStartedAt || !usagePatient ||
        voiceChatController.purpose !== "device-assistant" || !voiceChatController.isRecording ||
        countedSession.current === deviceAssistantStartedAt) return;
    countedSession.current = deviceAssistantStartedAt;
    try { readCounts(usagePatient, new Date(deviceAssistantStartedAt), timeZone, true); }
    catch { /* The voice assistant remains usable without local storage. */ }
  }, [deviceAssistantOpen, deviceAssistantStartedAt, usagePatient, timeZone,
    voiceChatController.purpose, voiceChatController.isRecording]);
  const [deviceAssistantInputStream, setDeviceAssistantInputStream] =
    useState<MediaStream | null>(null);
  const maintenanceModeActive =
    maintenanceModeExpiresAt !== null && maintenanceModeExpiresAt > Date.now();
  const availableNavigableViews = useMemo(() => {
    const enabledAppViews = enabledMainMenuItems(
      deviceSettings?.mainMenu?.items,
      {
        homeAssistant: Boolean(window.avatarmedikiShell?.homeAssistant),
        whatsapp: Boolean(window.avatarmedikiShell?.whatsapp),
      },
    ).map((item) => MAIN_MENU_APP_VOICE_VIEWS[item.appId]);
    return [
      "home",
      "main_menu",
      ...enabledAppViews,
      ...(maintenanceModeActive ? ["settings" as const] : []),
    ] satisfies NavigableViewId[];
  }, [deviceSettings?.mainMenu?.items, maintenanceModeActive]);
  const deviceAssistantTools = useMemo(
    () => [
      ...createDeviceAssistantRealtimeTools(
        callContacts,
        radioStations,
        availableNavigableViews,
      ),
      ...(activeAppControls?.screenActions || []).map((action) => ({
        type: "function" as const,
        name: action.toolName,
        description: `Steuert ausschließlich den aktuell geöffneten Bildschirm „${activeAppControls?.label || "Aktuelle Ansicht"}“: ${action.description}`,
        parameters: action.parameters,
      })),
    ],
    [
      activeAppControls,
      availableNavigableViews,
      callContacts,
      radioStations,
    ],
  );
  const [deviceAssistantStartPending, setDeviceAssistantStartPending] =
    useState(false);
  const showDeviceAssistantButton =
    deviceSettings?.voiceAssistant?.showButton === true;
  const deviceAssistantInputStreamRef = useRef<MediaStream | null>(null);
  const callAudioSuspendedRef = useRef(false);
  const suspendedCallTracksRef = useRef<
    Array<{ track: MediaStreamTrack; enabled: boolean }>
  >([]);
  const radioPausedForAssistantRef = useRef<string | null>(null);
  const radioChangedByAssistantRef = useRef(false);
  const [weatherLocation, setWeatherLocation] = useState(
    DEFAULT_WEATHER_LOCATION
  );
  const [weatherRefreshVersion, setWeatherRefreshVersion] = useState(0);
  const [photosRefreshVersion, setPhotosRefreshVersion] = useState(0);

  useEffect(() => {
    setWeatherLocation(readWeatherLocation());
  }, []);

  useEffect(() => {
    currentPathnameRef.current = currentPathname;
  }, [currentPathname]);

  useEffect(() => {
    const syncFromUrl = () => {
      const path = window.location.pathname;
      transitionHomeMenu(currentPathnameRef.current, path, () => {
        setCurrentPathname(path);
        setSettingsView(settingsViewFromPath(path));
        setMainMenuView(mainMenuViewFromPath(path));
      });
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);

    return () => {
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, []);

  const navigateToSettings = useCallback((view: SettingsView) => {
    const path = view === "menu" ? "/settings" : `/settings/${view}`;
    if (window.location.pathname !== path) {
      window.history.pushState({ settingsView: view }, "", path);
    }
    setCurrentPathname(path);
    setMainMenuView(null);
    setSettingsView(view);
  }, []);

  const navigateToMainMenuPath = useCallback((path: string) => {
    const view = mainMenuViewFromPath(path);
    if (!view) return;
    const previousPath = window.location.pathname;
    if (previousPath !== path) {
      window.history.pushState({ mainMenuView: view }, "", path);
    }
    transitionHomeMenu(previousPath, path, () => {
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView(view);
    });
  }, []);

  const navigateToMainMenu = useCallback(
    (view: MainMenuView) => {
      navigateToMainMenuPath(mainMenuPath(view));
    },
    [navigateToMainMenuPath],
  );

  const openMaintenanceMode = useCallback(
    (durationMinutes: number) => {
      const safeDuration = Math.min(
        MAX_MAINTENANCE_MODE_MINUTES,
        Math.max(1, Math.round(durationMinutes)),
      );
      setMaintenanceModeExpiresAt(Date.now() + safeDuration * 60_000);
      navigateToSettings("menu");
    },
    [navigateToSettings],
  );

  const closeMaintenanceMode = useCallback(() => {
    if (homeKiosk) sessionStorage.removeItem("inge.remote");
    setMaintenanceModeExpiresAt(null);
    navigateToMainMenu("menu");
  }, [navigateToMainMenu]);

  useEffect(() => {
    if (!homeKiosk) return;
    let active = true;
    const read = () => homeSettings().then(result => {
      if (!active) return;
      setKioskSettings(result);
      if (!result.canUnlock) setOpeningSettings(false);
    }).catch(() => {
      if (active) setOpeningSettings(false);
    });
    void read();
    window.addEventListener("online", read);
    return () => { active = false; window.removeEventListener("online", read); };
  }, []);

  useEffect(() => {
    if (!kioskSettings?.canUnlock || !openingSettings) return;
    void redeemMaintenance().then(granted => {
      if (granted && location.pathname === "/menu") openMaintenanceMode(5);
    }).catch(() => { /* No maintenance access without a confirmed handoff. */ })
      .finally(() => setOpeningSettings(false));
  }, [kioskSettings?.canUnlock, openingSettings, openMaintenanceMode]);

  useEffect(() => {
    if (maintenanceModeExpiresAt === null) return;
    const delay = Math.max(0, maintenanceModeExpiresAt - Date.now());
    const timeout = window.setTimeout(() => {
      if (homeKiosk) sessionStorage.removeItem("inge.remote");
      setMaintenanceModeExpiresAt(null);
      if (window.location.pathname.startsWith("/settings")) {
        navigateToMainMenu("menu");
      }
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [maintenanceModeExpiresAt, navigateToMainMenu]);

  useEffect(() => {
    if (!settingsView || maintenanceModeActive) return;
    navigateToMainMenu("menu");
  }, [maintenanceModeActive, navigateToMainMenu, settingsView]);

  useEffect(() => {
    if (photoHuntMessage?.type === "photo-hunt.start") {
      setLivePhotoHuntTaskId(photoHuntMessage.taskId);
      if (window.location.pathname !== "/menu/photo-hunt") {
        window.history.pushState(
          { mainMenuView: "photo-hunt" },
          "",
          "/menu/photo-hunt",
        );
      }
      setCurrentPathname("/menu/photo-hunt");
      setSettingsView(null);
      setMainMenuView("photo-hunt");
    }
    if (
      photoHuntMessage?.type === "photo-hunt.close" ||
      photoHuntMessage?.type === "photo-hunt.stop"
    ) {
      setLivePhotoHuntTaskId(null);
      setMainMenuView("menu");
    }
  }, [photoHuntMessage]);

  useEffect(() => {
    if (musicMessage?.type === "music-session.start") {
      const path = "/menu/music-making";
      if (window.location.pathname !== path) {
        window.history.pushState(
          { mainMenuView: "music-making" },
          "",
          path,
        );
      }
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("music-making");
      return;
    }

    if (
      musicMessage?.type === "music-session.stop" &&
      window.location.pathname.startsWith("/menu/music-making")
    ) {
      const path = "/menu";
      window.history.pushState({ mainMenuView: "menu" }, "", path);
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("menu");
    }
  }, [musicMessage]);

  useEffect(() => {
    if (wordGuessMessage?.type === "word-guess.start") {
      const path = "/menu/word-guess";
      if (window.location.pathname !== path) {
        window.history.pushState({ mainMenuView: "word-guess" }, "", path);
      }
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("word-guess");
      return;
    }

    if (
      wordGuessMessage?.type === "word-guess.stop" &&
      window.location.pathname === "/menu/word-guess"
    ) {
      const path = "/menu";
      window.history.pushState({ mainMenuView: "menu" }, "", path);
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("menu");
    }
  }, [wordGuessMessage]);

  useEffect(() => {
    if (sudokuMessage?.type === "sudoku-session.start") {
      const path = "/menu/sudoku";
      if (window.location.pathname !== path) {
        window.history.pushState({ mainMenuView: "sudoku" }, "", path);
      }
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("sudoku");
      return;
    }

    if (
      sudokuMessage?.type === "sudoku-session.stop" &&
      window.location.pathname === "/menu/sudoku"
    ) {
      const path = "/menu";
      window.history.pushState({ mainMenuView: "menu" }, "", path);
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("menu");
    }
  }, [sudokuMessage]);

  useEffect(() => {
    if (paintingMessage?.type === "painting-session.start") {
      const path = "/menu/painting";
      if (window.location.pathname !== path) {
        window.history.pushState({ mainMenuView: "painting" }, "", path);
      }
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("painting");
      return;
    }

    if (
      paintingMessage?.type === "painting-session.stop" &&
      window.location.pathname.startsWith("/menu/painting")
    ) {
      const path = "/menu";
      window.history.pushState({ mainMenuView: "menu" }, "", path);
      setCurrentPathname(path);
      setSettingsView(null);
      setMainMenuView("menu");
    }
  }, [paintingMessage]);

  const navigateHome = () => {
    const previousPath = window.location.pathname;
    if (previousPath !== "/") {
      window.history.pushState({}, "", "/");
    }
    transitionHomeMenu(previousPath, "/", () => {
      setCurrentPathname("/");
      setSettingsView(null);
      setMainMenuView(null);
    });
  };

  const closeMainMenu = navigateHome;

  const handleCompanionWeatherLocationChange = useCallback(
    (location: string) => {
      setWeatherLocation(location);
      setWeatherRefreshVersion((current) => current + 1);
    },
    []
  );

  const handleCompanionPhotosRefresh = useCallback(() => {
    setPhotosRefreshVersion((current) => current + 1);
  }, []);

  const fallbackView = useMemo(
    () => viewFromPathname(currentPathname),
    [currentPathname],
  );
  const notificationIsHomeScreenOnly =
    globalInfo?.dailyRoutinePresentation === "home" || globalInfo?.intakePresentation === "home";
  const notificationStatus = notificationIsHomeScreenOnly
    ? undefined
    : globalInfo?.status;
  const notificationTitle = notificationIsHomeScreenOnly
    ? undefined
    : globalInfo?.title;
  const nativeContentSuspended = Boolean(
    (deviceAssistantOpen && !deviceAssistantMinimized) ||
      callState.phase !== "idle" ||
      activeIntakeTime ||
      (notificationStatus &&
        !["empty", "idle", "not-listening", "scene"].includes(
          notificationStatus,
        )),
  );
  const homeAssistantAlertsSuspended = Boolean(
    (deviceAssistantOpen && !deviceAssistantMinimized) ||
      callState.phase !== "idle" ||
      activeIntakeTime ||
      (notificationStatus &&
        ["warning", "error"].includes(notificationStatus)),
  );

  const [albumCard, setAlbumCard] = useState<string | null>(null);
  const [bookCard, setBookCard] = useState<string | null>(null);
  const bookContext = useMemo(() => ({
    album: albumCard, id: bookCard, clear: () => setBookCard(null),
    busy: nativeContentSuspended || cameraActive || officialWarning || homeAlert || deviceAssistantOpen ||
      voiceChatController.isRecording || voiceChatController.isPlayingAudio || voiceChatController.isSpeaking ||
      ["loading", "playing"].includes(radioState.playbackState) || !spotify.playback.paused,
  }), [bookCard, albumCard, nativeContentSuspended, cameraActive, officialWarning, homeAlert, deviceAssistantOpen,
    voiceChatController.isRecording, voiceChatController.isPlayingAudio, voiceChatController.isSpeaking,
    radioState.playbackState, spotify.playback.paused]);
  useNfcCards({
    albums: deviceSettings?.photoGallery?.albums, setAlbum: setAlbumCard,
    books: deviceSettings?.books, setBook: setBookCard,
    cards: deviceSettings?.controller?.cards,
    enabled: enabledMainMenuItems(deviceSettings?.mainMenu?.items).map(item => item.appId),
    busy: (nativeContentSuspended && callState.phase !== "incoming") || !!activeIntakeTime || cameraActive || !!settingsView || maintenanceModeActive ||
      deviceAssistantOpen || deviceAssistantStartPending || officialWarning || homeAlert || quiet ||
      voiceChatController.isRecording || voiceChatController.isPlayingAudio || voiceChatController.isSpeaking ||
      activeAppControls?.id === "notification_dialog" ||
      ["loading", "playing"].includes(radioState.playbackState) ||
      !spotify.playback.paused || spotify.playerLoading,
    view: currentPathname === "/" ? "home" : mainMenuView,
    navigate: view => view === "home" ? navigateHome() : navigateToMainMenu(view),
    contacts: callContacts, startCall, call: callState, acceptCall, hangUp,
    stations: radioStations, station: radioState.selectedStationId, startRadio, stopRadio,
    playlists: spotify.playlists, playlist: spotify.playback.playlistId,
    playPlaylist: spotify.playPlaylist, stopPlaylist: spotify.pausePlayback,
  });

  useSelectionSpeech(
    announceSelection === true,
    isMuted || nativeContentSuspended || deviceAssistantOpen || deviceAssistantStartPending ||
      voiceChatController.isRecording || voiceChatController.isPlayingAudio ||
      voiceChatController.isSpeaking || officialWarning || homeAlert || quiet
      ? 0 : playbackVolumePercent,
  );

  useAppAutoUpdate(
    (currentPathname === "/" || currentPathname === "/menu") &&
    !maintenanceModeActive && !settingsView &&
    callState.phase === "idle" && activeIntakeTime === null &&
    !deviceAssistantOpen && !deviceAssistantStartPending &&
    !voiceChatController.isRecording && !voiceChatController.isConnecting &&
    !voiceChatController.isWaiting && !voiceChatController.isSpeaking &&
    !voiceChatController.isPlayingAudio && !voiceChatController.isAssistantTurnActive &&
    (!notificationStatus || ["empty", "idle", "not-listening", "scene"].includes(notificationStatus)) &&
    activeAppControls?.id !== "notification_dialog" &&
    !["loading", "playing"].includes(radioState.playbackState) &&
    spotify.playback.paused && !spotify.playerLoading,
  );

  useRegisterActiveAppControls({
    id: "current_view",
    label: fallbackView.label,
    priority: -100,
    getState: () => ({ view: fallbackView.label }),
  });

  const deviceAssistantContext = useMemo(
    () =>
      createDeviceAssistantContext({
        pathname: currentPathname,
        todayEntries,
        weatherLocation,
        cameraActive,
        medicationIntakeActive: activeIntakeTime !== null,
        notificationStatus,
        notificationTitle,
        callContacts,
        activeApplication: activeAppControls
          ? {
              id: activeAppControls.id,
              label: activeAppControls.label,
              actions: activeAppControls.actions,
              state: activeAppControls.state,
              navigation: activeAppControls.navigation,
            }
          : undefined,
        audio: {
          volumePercent: isMuted ? 0 : volumePercent,
          muted: isMuted,
          radio: {
            stationId: selectedRadioStation?.id || null,
            stationName: selectedRadioStation?.name || null,
            playbackState: radioState.playbackState,
          },
        },
        call: {
          phase: callState.phase,
          contactName: callState.contact?.name || null,
        },
        now: deviceAssistantStartedAt
          ? new Date(deviceAssistantStartedAt)
          : new Date(),
      }),
    [
      currentPathname,
      deviceAssistantStartedAt,
      activeIntakeTime,
      activeAppControls,
      cameraActive,
      callState.contact?.name,
      callState.phase,
      callContacts,
      notificationStatus,
      notificationTitle,
      isMuted,
      radioState.playbackState,
      selectedRadioStation?.id,
      selectedRadioStation?.name,
      todayEntries,
      volumePercent,
      weatherLocation,
    ]
  );
  const deviceAssistantInstructions = useMemo(
    () => buildDeviceAssistantSystemPrompt(deviceAssistantContext),
    [deviceAssistantContext]
  );
  const voiceAssistantTranscriptionTerms = useMemo(
    () => [
      ...availableNavigableViews.map((view) => navigationTarget(view).label),
      ...callContacts.map(({ name }) => name),
      ...radioStations.map(({ name }) => name),
      ...(deviceSettings?.providers?.entries || []).flatMap((provider) => [
        provider.name,
        provider.category,
      ]),
      ...(deviceSettings?.calendar?.entries || []).map(({ title }) => title),
      ...(deviceSettings?.dailyRoutines?.entries || []).flatMap((routine) => [
        routine.title,
        ...routine.responseOptions.map(({ label }) => label),
      ]),
      ...(deviceSettings?.spotify?.playlists || []).map(({ name }) => name),
      ...(deviceSettings?.youtube?.playlists || []).map(({ name }) => name),
      ...deviceAssistantContext.medicationPlan.entries.flatMap((entry) => [
        entry.name,
        entry.dosageForm,
      ]),
    ],
    [
      availableNavigableViews,
      callContacts,
      deviceAssistantContext.medicationPlan.entries,
      deviceSettings?.calendar?.entries,
      deviceSettings?.dailyRoutines?.entries,
      deviceSettings?.providers?.entries,
      deviceSettings?.spotify?.playlists,
      deviceSettings?.youtube?.playlists,
      radioStations,
    ],
  );

  const restoreCallAudio = useCallback(() => {
    const assistantStream = deviceAssistantInputStreamRef.current;
    assistantStream?.getTracks().forEach((track) => track.stop());
    deviceAssistantInputStreamRef.current = null;
    setDeviceAssistantInputStream(null);

    if (!callAudioSuspendedRef.current) return;
    suspendedCallTracksRef.current.forEach(({ track, enabled }) => {
      if (track.readyState === "live") track.enabled = enabled;
    });
    suspendedCallTracksRef.current = [];
    callAudioSuspendedRef.current = false;
  }, []);

  const suspendCallAudioForAssistant = useCallback(() => {
    const callUsesAudio =
      callState.phase === "incoming" ||
      callState.phase === "outgoing" ||
      callState.phase === "connecting" ||
      callState.phase === "active";
    if (!callUsesAudio) return null;

    restoreCallAudio();
    const sourceTracks = (localStream?.getAudioTracks() || []).filter(
      (track) => track.readyState === "live"
    );
    const assistantTracks = sourceTracks.map((track) => {
      const clone = track.clone();
      clone.enabled = true;
      return clone;
    });
    const remoteAudioTracks = remoteStream?.getAudioTracks() || [];
    const callTracks = [...sourceTracks, ...remoteAudioTracks];
    suspendedCallTracksRef.current = callTracks.map((track) => ({
      track,
      enabled: track.enabled,
    }));
    callTracks.forEach((track) => {
      if (track.readyState === "live") track.enabled = false;
    });

    callAudioSuspendedRef.current = true;
    const assistantStream =
      assistantTracks.length > 0 ? new MediaStream(assistantTracks) : null;
    deviceAssistantInputStreamRef.current = assistantStream;
    setDeviceAssistantInputStream(assistantStream);
    return assistantStream;
  }, [callState.phase, localStream, remoteStream, restoreCallAudio]);

  const hideDeviceAssistant = useCallback(() => {
    setDeviceAssistantOpen(false);
    setDeviceAssistantMinimized(false);
    restoreCallAudio();
    const pausedStationId = radioPausedForAssistantRef.current;
    radioPausedForAssistantRef.current = null;
    if (pausedStationId && !radioChangedByAssistantRef.current) {
      void startRadio(pausedStationId);
    }
    radioChangedByAssistantRef.current = false;
  }, [restoreCallAudio, startRadio]);

  const closeDeviceAssistant = useCallback(() => {
    setDeviceAssistantStartPending(false);
    hideDeviceAssistant();
    setVoiceChatController((current) => ({
      ...current,
      stopRequestSignal: current.stopRequestSignal + 1,
    }));
  }, [hideDeviceAssistant, setVoiceChatController]);

  const beginDeviceAssistant = useCallback(() => {
    setDeviceAssistantStartPending(false);
    void refreshContacts();
    suspendCallAudioForAssistant();
    radioChangedByAssistantRef.current = false;
    if (
      !radioPausedForAssistantRef.current &&
      selectedRadioStation &&
      (radioState.playbackState === "playing" ||
        radioState.playbackState === "loading")
    ) {
      radioPausedForAssistantRef.current = selectedRadioStation.id;
      stopRadio();
    }
    setDeviceAssistantStartedAt(Date.now());
    setDeviceAssistantMinimized(false);
    setDeviceAssistantOpen(true);
    setVoiceChatController((current) => {
      const shouldStopCurrentSession =
        current.isRecording || current.isConnecting;

      return {
        ...current,
        purpose: "device-assistant",
        endedReason: null,
        contextHint: undefined,
        onConclusion: undefined,
        onSessionStateChange: undefined,
        stopRequestSignal: shouldStopCurrentSession
          ? current.stopRequestSignal + 1
          : current.stopRequestSignal,
        startRequestSignal: current.startRequestSignal + 1,
      };
    });
  }, [
    radioState.playbackState,
    selectedRadioStation,
    setVoiceChatController,
    stopRadio,
    suspendCallAudioForAssistant,
    refreshContacts,
  ]);

  const startDeviceAssistant = useCallback(() => {
    const waitingForCallMicrophone =
      (callState.phase === "outgoing" || callState.phase === "connecting") &&
      !(localStream?.getAudioTracks() || []).some(
        (track) => track.readyState === "live"
      );
    if (waitingForCallMicrophone) {
      setDeviceAssistantStartPending(true);
      return;
    }
    beginDeviceAssistant();
  }, [beginDeviceAssistant, callState.phase, localStream]);

  useEffect(() => {
    if (!deviceAssistantStartPending) return;
    const callMediaReady = (localStream?.getAudioTracks() || []).some(
      (track) => track.readyState === "live"
    );
    const callNoLongerConnecting =
      callState.phase !== "outgoing" && callState.phase !== "connecting";
    if (callMediaReady || callNoLongerConnecting) beginDeviceAssistant();
  }, [
    beginDeviceAssistant,
    callState.phase,
    deviceAssistantStartPending,
    localStream,
  ]);

  useEffect(() => restoreCallAudio, [restoreCallAudio]);

  useEffect(() => {
    if (!deviceAssistantOpen || !callAudioSuspendedRef.current) return;
    const knownTracks = suspendedCallTracksRef.current;
    [
      ...(localStream?.getAudioTracks() || []),
      ...(remoteStream?.getAudioTracks() || []),
    ]
      .filter((track) => track.readyState === "live")
      .forEach((track) => {
        if (!knownTracks.some((entry) => entry.track === track)) {
          knownTracks.push({ track, enabled: track.enabled });
        }
        track.enabled = false;
      });
  }, [deviceAssistantOpen, localStream, remoteStream]);

  const retryDeviceAssistant = useCallback(() => {
    setDeviceAssistantMinimized(false);
    setVoiceChatController((current) => ({
      ...current,
      error: null,
      stopRequestSignal: current.stopRequestSignal + 1,
    }));
    window.setTimeout(startDeviceAssistant, 150);
  }, [setVoiceChatController, startDeviceAssistant]);

  useEffect(() => {
    if (!deviceAssistantOpen || voiceChatController.purpose !== "device-assistant" ||
      voiceChatController.endedReason !== "inactivity") return;
    hideDeviceAssistant();
    // Existing medication, call and other important notices retain priority.
    setGlobalInfo((current) => current?.status &&
      !["empty", "idle", "not-listening", "scene"].includes(current.status)
      ? current
      : {
          status: "info",
          title: CONVERSATION_IDLE_MESSAGE,
          actionLabel: "Gespräch neu starten",
          onAction: () => {
            setGlobalInfo({});
            startDeviceAssistant();
          },
        });
  }, [deviceAssistantOpen, voiceChatController.purpose, voiceChatController.endedReason,
    hideDeviceAssistant, setGlobalInfo, startDeviceAssistant]);

  useEffect(() => {
    if (voiceChatController.error) setDeviceAssistantMinimized(false);
  }, [voiceChatController.error]);

  useEffect(() => {
    const handleAssistantKey = (event: KeyboardEvent) => {
      const isBKey = event.code === "KeyB" || event.key?.toLowerCase() === "b";
      if (
        !isBKey ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        isTextEntryActive(event)
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (deviceAssistantOpen || deviceAssistantStartPending) {
        closeDeviceAssistant();
      } else {
        startDeviceAssistant();
      }
    };

    window.addEventListener("keydown", handleAssistantKey, true);
    return () =>
      window.removeEventListener("keydown", handleAssistantKey, true);
  }, [
    closeDeviceAssistant,
    deviceAssistantOpen,
    deviceAssistantStartPending,
    startDeviceAssistant,
  ]);

  useEffect(() => {
    if (
      !deviceAssistantOpen ||
      voiceChatController.purpose === "device-assistant"
    ) {
      return;
    }

    closeDeviceAssistant();
  }, [closeDeviceAssistant, deviceAssistantOpen, voiceChatController.purpose]);

  const deviceStatus = useMemo<DeviceStatus>(() => ({
    app: viewFromPathname(currentPathname),
    activeApplication: activeAppControls ? { id: activeAppControls.id, label: activeAppControls.label } : null,
    audio: {
      volumePercent, muted: isMuted,
      radio: { stationId: selectedRadioStation?.id ?? null, stationName: selectedRadioStation?.name ?? null, playbackState: radioState.playbackState },
    },
    media: {
      spotify: spotifyStatus(spotify.playback, spotify.playerReady),
      youtube: {
        title: activeAppControls?.id === "youtube" && typeof activeAppControls.state?.currentVideo === "string"
          ? activeAppControls.state.currentVideo : null,
        playbackState: activeAppControls?.id === "youtube" ? "unknown" : "idle",
      },
    },
    brightness,
    activity: { cameraActive, callPhase: callState.phase, assistantActive: deviceAssistantOpen },
  }), [currentPathname, activeAppControls, volumePercent, isMuted, selectedRadioStation, radioState.playbackState,
    spotify.playback, spotify.playerReady, brightness, cameraActive, callState.phase, deviceAssistantOpen]);

  const executeDeviceAssistantTool = useCallback(
    async (rawCall: RealtimeDeviceAssistantToolCall) => {
      const screenActionResult = await executeActiveScreenTool(
        rawCall.name,
        rawCall.arguments,
      );
      if (screenActionResult) {
        if (screenActionResult.ok) {
          if (screenActionResult.endAssistantSession) {
            hideDeviceAssistant();
          } else {
            setDeviceAssistantMinimized(true);
          }
        }
        return {
          output: {
            tool: rawCall.name,
            ...screenActionResult,
          },
          endSession:
            screenActionResult.ok && screenActionResult.endAssistantSession,
        };
      }

      let toolCall;
      try {
        toolCall = parseDeviceAssistantToolCall(
          rawCall.name,
          rawCall.arguments,
          callContacts,
          radioStations.map(({ id }) => id),
          availableNavigableViews,
        );
      } catch (error) {
        const message =
          error instanceof DeviceAssistantToolArgumentError
            ? error.message
            : "Diese Geräteaktion ist nicht freigegeben.";
        return {
          output: {
            ok: false,
            tool: rawCall.name,
            error: { code: "invalid_arguments", message },
          },
        };
      }

      if (toolCall.name === "get_device_status") {
        return { output: { ok: true, tool: toolCall.name, status: deviceStatus } };
      }
      if (toolCall.name === "set_screen_brightness") {
        try {
          const result = await setScreenBrightness(toolCall.arguments.percent);
          return { output: { ok: true, tool: toolCall.name, percent: result.percent } };
        } catch {
          return { output: { ok: false, tool: toolCall.name, error: { code: "unavailable", message: "Die Bildschirmhelligkeit konnte nicht geändert werden." } } };
        }
      }
      if (toolCall.name === "control_spotify") {
        if (!spotify.playback.trackName || !spotify.playerReady) {
          return { output: { ok: false, tool: toolCall.name, error: { code: "not_active", message: "Es ist kein Spotify-Titel zur Steuerung bereit." } } };
        }
        // Release voice resources before resuming music, just like screen media actions.
        hideDeviceAssistant();
        const action = toolCall.arguments.action;
        const result = await (action === "pause" ? spotify.pausePlayback()
          : action === "resume" ? spotify.resumePlayback()
          : action === "next" ? spotify.nextTrack() : spotify.previousTrack());
        return { output: { tool: toolCall.name, ...result }, endSession: result.ok };
      }

      const freshContext = () =>
        createDeviceAssistantContext({
          pathname: currentPathname,
          todayEntries,
          weatherLocation: readWeatherLocation(),
          cameraActive,
          medicationIntakeActive: activeIntakeTime !== null,
          notificationStatus,
          notificationTitle,
          callContacts,
          activeApplication: activeAppControls
            ? {
                id: activeAppControls.id,
                label: activeAppControls.label,
                actions: activeAppControls.actions,
                state: getActiveAppState(),
                navigation: activeAppControls.navigation,
              }
            : undefined,
          audio: {
            volumePercent: isMuted ? 0 : volumePercent,
            muted: isMuted,
            radio: {
              stationId: selectedRadioStation?.id || null,
              stationName: selectedRadioStation?.name || null,
              playbackState: radioState.playbackState,
            },
          },
          call: {
            phase: callState.phase,
            contactName: callState.contact?.name || null,
          },
        });

      if (toolCall.name === "navigate_to_view") {
        const target = navigationTarget(toolCall.arguments.view);
        if (toolCall.arguments.view === "settings") {
          if (!maintenanceModeActive) {
            return {
              output: {
                ok: false,
                tool: toolCall.name,
                error: {
                  code: "caregiver_only",
                  message:
                    "Die Einstellungen können nur über den Wartungsmodus der Companion App geöffnet werden.",
                },
              },
            };
          }
          navigateToSettings("menu");
        } else if (target.path === "/") {
          navigateHome();
        } else {
          navigateToMainMenuPath(target.path);
        }

        const shouldEndSession = shouldEndAssistantSessionForView(
          toolCall.arguments.view,
        ) || (toolCall.arguments.view === "home_assistant" && Boolean(window.avatarmedikiShell?.homeAssistant));
        if (shouldEndSession) hideDeviceAssistant();
        else setDeviceAssistantMinimized(true);
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            view: target,
          },
          endSession: shouldEndSession,
        };
      }

      if (toolCall.name === "go_back") {
        const activeBackResult = await executeActiveAppBack();
        if (activeBackResult) {
          if (!activeBackResult.ok) {
            return {
              output: {
                ok: false,
                tool: toolCall.name,
                error: activeBackResult.error,
              },
            };
          }
          setDeviceAssistantMinimized(true);
          return {
            output: {
              ok: true,
              tool: toolCall.name,
              application: {
                id: activeBackResult.appId,
                label: activeBackResult.appLabel,
              },
              message: activeBackResult.message,
              state: activeBackResult.state || null,
            },
            endSession: false,
          };
        }

        let target;
        if (settingsView) {
          if (settingsView === "menu") {
            navigateToMainMenu("menu");
            target = navigationTarget("main_menu");
          } else {
            navigateToSettings("menu");
            target = navigationTarget("settings");
          }
        } else if (mainMenuView) {
          if (mainMenuView === "menu") {
            navigateHome();
            target = navigationTarget("home");
          } else if (mainMenuView === "radio-play") {
            navigateToMainMenu("radio");
            target = navigationTarget("radio");
          } else if (mainMenuView === "spotify-play") {
            navigateToMainMenu("spotify");
            target = navigationTarget("spotify");
          } else if (mainMenuView === "music-making-play") {
            navigateToMainMenu("music-making");
            target = navigationTarget("music_making");
          } else if (mainMenuView === "youtube-play") {
            const youtubeRoute = youtubeRouteFromPathname(currentPathname);
            navigateToMainMenuPath(
              youtubeRoute ? youtubeParentPath(youtubeRoute) : "/menu/youtube",
            );
            target = navigationTarget("youtube");
          } else {
            navigateToMainMenu("menu");
            target = navigationTarget("main_menu");
          }
        } else {
          return {
            output: {
              ok: false,
              tool: toolCall.name,
              error: {
                code: "not_supported",
                message: "Die Startseite ist bereits geöffnet.",
              },
            },
          };
        }

        setDeviceAssistantMinimized(true);
        return {
          output: { ok: true, tool: toolCall.name, view: target },
          endSession: false,
        };
      }

      if (toolCall.name === "control_current_app") {
        const result = await executeActiveAppAction(toolCall.arguments.action);
        if (!result.ok) {
          return {
            output: {
              ok: false,
              tool: toolCall.name,
              error: result.error,
            },
          };
        }

        if (result.appId === "radio") {
          radioChangedByAssistantRef.current = true;
        }
        const shouldEndSession = ["radio", "spotify", "youtube"].includes(
          result.appId,
        );
        if (shouldEndSession) hideDeviceAssistant();
        else setDeviceAssistantMinimized(true);
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            action: result.action,
            application: { id: result.appId, label: result.appLabel },
            message: result.message,
            state: result.state || null,
          },
          endSession: shouldEndSession,
        };
      }

      if (toolCall.name === "get_current_context") {
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            context: freshContext(),
          },
        };
      }

      if (toolCall.name === "get_device_capabilities") {
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            tools: deviceAssistantTools.map((tool) => tool.name),
            navigableViews: availableNavigableViews.map((view) =>
              navigationTarget(view),
            ),
            currentApplication: activeAppControls
              ? {
                  id: activeAppControls.id,
                  label: activeAppControls.label,
                  actions: activeAppControls.actions,
                  state: activeAppControls.state,
                  navigation: activeAppControls.navigation,
                }
              : null,
            currentApplicationState: getActiveAppState(),
            radioStations: radioStations.map(({ id, name }) => ({ id, name })),
            callContacts: freshContext().callContactNames.map((name) => ({
              name,
            })),
            volumeScope,
          },
        };
      }

      if (toolCall.name === "get_medication_plan") {
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            medicationPlan: freshContext().medicationPlan,
          },
        };
      }

      if (toolCall.name === "start_radio") {
        const result = await startRadio(toolCall.arguments.station_id);
        if (!result.ok) {
          return {
            output: {
              ok: false,
              tool: toolCall.name,
              error: result.error,
            },
          };
        }

        radioChangedByAssistantRef.current = true;
        navigateToMainMenu("radio-play");
        hideDeviceAssistant();
        return {
          output: { tool: toolCall.name, ...result },
          endSession: true,
        };
      }

      if (toolCall.name === "stop_radio") {
        radioChangedByAssistantRef.current = true;
        const result = stopRadio();
        hideDeviceAssistant();
        return {
          output: { tool: toolCall.name, ...result },
          endSession: true,
        };
      }

      if (toolCall.name === "set_global_volume") {
        const { mode, percent } = toolCall.arguments;
        const result = await (
          mode === "set"
            ? setVolume(percent as number)
            : mode === "increase"
            ? changeVolume(10)
            : mode === "decrease"
            ? changeVolume(-10)
            : mode === "mute"
            ? mute()
            : unmute());
        return {
          output: {
            tool: toolCall.name,
            scope: volumeScope,
            ...result,
          },
        };
      }

      if (toolCall.name === "get_audio_status") {
        const context = freshContext();
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            audio: context.audio,
            call: context.call,
            scope: volumeScope,
          },
        };
      }

      if (toolCall.name === "get_weather") {
        const location = toolCall.arguments.location || readWeatherLocation();
        try {
          const params = new URLSearchParams({ location, language: "de" });
          const response = await fetch(`/api/weather?${params}`, {
            headers: pairedDeviceHeaders(),
            cache: "no-store",
          });
          if (!response.ok) {
            throw new Error(`Weather request failed with ${response.status}`);
          }

          const weather = formatWeatherSnapshot(
            await response.json(),
            location
          );
          if (!weather) throw new Error("Invalid weather response");

          return {
            output: { ok: true, tool: toolCall.name, weather },
          };
        } catch (error) {
          console.error("Device assistant weather lookup failed:", error);
          return {
            output: {
              ok: false,
              tool: toolCall.name,
              error: {
                code: "unavailable",
                message: "Die Wetterdaten sind gerade nicht verfügbar.",
              },
            },
          };
        }
      }

      if (toolCall.name === "end_call") {
        if (callState.phase === "incoming") {
          declineCall();
        } else if (
          callState.phase === "outgoing" ||
          callState.phase === "connecting" ||
          callState.phase === "active"
        ) {
          hangUp();
        } else {
          return {
            output: {
              ok: false,
              tool: toolCall.name,
              error: {
                code: "not_active",
                message: "Es gibt gerade keinen laufenden Anruf.",
              },
            },
          };
        }

        hideDeviceAssistant();
        return {
          output: {
            ok: true,
            tool: toolCall.name,
            status: callState.phase === "incoming" ? "declined" : "ended",
          },
          endSession: true,
        };
      }

      const contact = findCallContact(
        toolCall.arguments.contact_id,
        callContacts,
      );
      if (!contact || callState.phase !== "idle") {
        return {
          output: {
            ok: false,
            tool: toolCall.name,
            error: {
              code: "unavailable",
              message: "Der Anruf kann gerade nicht gestartet werden.",
            },
          },
        };
      }

      const radioStationToRestore = radioPausedForAssistantRef.current;
      radioChangedByAssistantRef.current = true;
      hideDeviceAssistant();
      const started = await startCall(contact.id);
      if (!started) {
        if (radioStationToRestore) void startRadio(radioStationToRestore);
        return {
          output: {
            ok: false,
            tool: toolCall.name,
            error: {
              code: "unavailable",
              message: "Der Anruf konnte nicht gestartet werden.",
            },
          },
          endSession: true,
        };
      }
      return {
        output: {
          ok: true,
          tool: toolCall.name,
          contact: { id: contact.id, name: contact.name },
          status: "starting",
        },
        endSession: true,
      };
    },
    [
      activeIntakeTime,
      activeAppControls,
      availableNavigableViews,
      cameraActive,
      callState.contact?.name,
      callState.phase,
      callContacts,
      volumeScope,
      changeVolume,
      currentPathname,
      deviceAssistantTools,
      declineCall,
      executeActiveAppAction,
      executeActiveAppBack,
      deviceStatus,
      spotify,
      executeActiveScreenTool,
      notificationStatus,
      notificationTitle,
      getActiveAppState,
      hangUp,
      hideDeviceAssistant,
      isMuted,
      mainMenuView,
      maintenanceModeActive,
      mute,
      navigateToMainMenu,
      navigateToMainMenuPath,
      navigateToSettings,
      radioState.playbackState,
      radioStations,
      selectedRadioStation?.id,
      selectedRadioStation?.name,
      setVolume,
      settingsView,
      startCall,
      startRadio,
      stopRadio,
      todayEntries,
      unmute,
      volumePercent,
    ]
  );

  // HTTP automations and voice share validation and the exact same handlers.
  const automationHandler = useRef<(command: { id: string; deadline: number; name: string; arguments: unknown; expectedAppId?: string }) => void>(() => {});
  useEffect(() => {
    const control = window.avatarmedikiShell?.deviceControl;
    if (!control) return;
    automationHandler.current = (command) => {
      void (async () => {
        if (Date.now() >= command.deadline) return;
        let output: unknown;
        if (command.name === "capabilities") {
          output = {
            ok: true,
            version: 1,
            commands: createDeviceAssistantRealtimeTools(callContacts, radioStations, availableNavigableViews)
              .filter(tool => automationCommands.includes(tool.name)),
            activeApplication: deviceStatus.activeApplication,
            relativeActions: activeAppControls?.actions ?? [],
            radioStations: radioStations.map(({ id, name }) => ({ id, name })),
          };
        } else if (command.name === "state") {
          output = { ok: true, ...deviceStatus };
        } else if (automationCommands.includes(command.name)) {
          if (["go_back", "control_current_app"].includes(command.name) && command.expectedAppId !== activeAppControls?.id) {
            await control.reply(command.id, { ok: false, error: { code: "stale_application" } });
            return;
          }
          output = (await executeDeviceAssistantTool(command)).output;
          if (["go_back", "control_current_app"].includes(command.name)) {
            const result = output as { ok: boolean; error?: { code: string } };
            output = result.ok ? { ok: true, tool: command.name }
              : { ok: false, tool: command.name, error: { code: result.error?.code ?? "failed" } };
          }
        } else {
          output = { ok: false, error: { code: "unsupported_command" } };
        }
        await control.reply(command.id, output);
      })().catch(() => { void control.reply(command.id, { ok: false, error: { code: "execution_failed" } }).catch(() => {}); });
    };
  }, [executeDeviceAssistantTool, callContacts, radioStations, availableNavigableViews, volumePercent, isMuted, selectedRadioStation, radioState.playbackState, deviceStatus, activeAppControls]);
  useEffect(() => window.avatarmedikiShell?.deviceControl?.subscribe(command => automationHandler.current(command)), []);

  useEffect(() => {
    const control = window.avatarmedikiShell?.deviceControl;
    if (!control?.publishState) return;
    const publish = () => { void control.publishState(deviceStatus).catch(() => {}); };
    publish();
    const heartbeat = window.setInterval(publish, 10_000);
    return () => window.clearInterval(heartbeat);
  }, [deviceStatus]);

  const lastUserTranscript =
    voiceChatController.lastUserText ||
    [...voiceChatController.conversationHistory]
      .reverse()
      .find((message) => message.role === "user")?.text ||
    null;
  const lastAssistantTranscript =
    voiceChatController.lastAiText ||
    [...voiceChatController.conversationHistory]
      .reverse()
      .find((message) => message.role === "assistant")?.text ||
    null;

  return (
    <BookCardContext.Provider value={bookContext}>
    <QuietHoursContext.Provider value={quiet}>
      <CompanionBridge
        onWeatherLocationChange={handleCompanionWeatherLocationChange}
        onPhotosRefresh={handleCompanionPhotosRefresh}
        onMaintenanceOpen={openMaintenanceMode}
      />
      <ControllerInput />
      {currentPathname === "/" && !nativeContentSuspended && !settingsView ? (
        <DeviceShortcuts
          back={() => navigateToMainMenu("menu")}
        />
      ) : null}
      <OfficialWarnings onVisible={setOfficialWarning} />
      {/* <Weather /> */}
      <IdleScreen onOpenMenu={() => navigateToMainMenu("menu")} onOpenPhotos={() => navigateToMainMenu("photos")} />
      <ScreenPower
        scheduled={quiet && !maintenanceModeActive && !nativeContentSuspended && !deviceAssistantOpen &&
          (currentPathname === "/" || mainMenuView === "menu" || mainMenuView === "photos")}
        showClock={quietHours?.showClock === true}
        timeZone={timeZone}
        visible={currentPathname === "/" && !nativeContentSuspended}
        reserveAssistantSpace={showDeviceAssistantButton && !deviceAssistantOpen}
        wakeRequested={Boolean(cameraActive || activeIntakeTime || officialWarning || homeAlert ||
          ["warning", "error", "question", "reminder"].includes(globalInfo?.status || "") ||
          callState.phase === "incoming")}
      />
      {persistentApps.map(({ id, Screen }) => (
        <Screen
          key={id}
          active={mainMenuView === appTarget(id)}
          onReturn={() => navigateToMainMenu("menu")}
        />
      ))}
      <CalendarReminderScheduler />
      <EverydayReminders />
      <DailyRoutineScheduler />
      <Notifications />
      <HomeAssistantAlerts
        onVisible={setHomeAlert}
        suspended={homeAssistantAlertsSuspended}
        homeAssistantOpen={mainMenuView === "home-assistant"}
        onOpenHomeAssistant={() => navigateToMainMenu("home-assistant")}
      />
      <LiveMedicationAudioChat
        deviceAssistantInstructions={deviceAssistantInstructions}
        deviceAssistantTools={deviceAssistantTools}
        realtimeModel={deviceSettings?.voiceAssistant?.realtimeModel}
        transcriptionModel={
          deviceSettings?.voiceAssistant?.transcriptionModel
        }
        transcriptionHints={
          deviceSettings?.voiceAssistant?.transcriptionHints
        }
        transcriptionTerms={voiceAssistantTranscriptionTerms}
        deviceAssistantInputStream={deviceAssistantInputStream}
        onDeviceAssistantToolCall={executeDeviceAssistantTool}
      />
      <DeviceVoiceAssistantPanel
        isOpen={deviceAssistantOpen}
        isMinimized={deviceAssistantMinimized}
        status={deviceAssistantStatus(voiceChatController)}
        userTranscript={lastUserTranscript}
        assistantTranscript={lastAssistantTranscript}
        errorMessage={voiceChatController.error}
        onClose={closeDeviceAssistant}
        onExpand={() => setDeviceAssistantMinimized(false)}
        onRetry={retryDeviceAssistant}
      />
      {showDeviceAssistantButton && !deviceAssistantOpen ? (
        <AccessibleButton
          type="button"
          kind="hidden"
          className={styles.deviceAssistantButton}
          onClick={startDeviceAssistant}
          disabled={deviceAssistantStartPending}
          aria-label={
            deviceAssistantStartPending
              ? "Sprachchat wird gestartet"
              : "Sprachchat starten"
          }
          title="Sprachchat starten"
        >
          <AppIcon icon={IconMicrophone} />
        </AccessibleButton>
      ) : null}
      <VideoCallOverlay audioSuppressed={deviceAssistantOpen} />
      {mainMenuView !== "radio-play" &&
      mainMenuView !== "spotify-play" &&
      mainMenuView !== "whatsapp" ? (
        <MusicVolumeSidebar
          onOpenSource={(source) =>
            navigateToMainMenu(
              source === "radio" ? "radio-play" : "spotify-play",
            )
          }
        />
      ) : null}
      {mainMenuView !== "photo-hunt" && currentPathname !== "/" ? (
        <AccessibleButton
          type="button"
          kind="hidden"
          className={`${styles.mainMenuButton} ${
            mainMenuView ? styles.mainMenuButtonActive : ""
          }`}
          onClick={() =>
            settingsView
              ? closeMaintenanceMode()
              : navigateToMainMenu(mainMenuView || "menu")
          }
          aria-label="Hauptmenü öffnen"
          title="Hauptmenü öffnen"
        >
          <AppIcon icon={IconLayoutGrid} />
        </AccessibleButton>
      ) : null}
      {settingsView && maintenanceModeActive ? (
        <DeferredScreen onReturn={closeMaintenanceMode}>
          <Settings
            hasRemote={Boolean(kioskSettings)}
            localPin={kioskSettings?.localProfile ? !!kioskSettings.pin : undefined}
            onPinChange={pin => setKioskSettings(current => current && { ...current, pin, locked: false })}
            view={settingsView}
            onNavigate={navigateToSettings}
            onBack={() => navigateToSettings("menu")}
            onClose={closeMaintenanceMode}
          />
        </DeferredScreen>
      ) : null}
      {openingSettings && mainMenuView === "menu" ? (
        <PatientScreen centered ariaLabel="Einstellungen öffnen">
          <ScreenState kind="loading" title="Einstellungen werden geöffnet …" />
        </PatientScreen>
      ) : mainMenuView && !persistentApps.some(app => appTarget(app.id) === mainMenuView) ? (
        <DeferredScreen onReturn={closeMainMenu} returnAriaLabel="Zurück zur Startseite">
          <MainMenu
            key={
              mainMenuView === "weather"
                ? `weather-${weatherRefreshVersion}`
                : mainMenuView === "photos"
                ? `photos-${photosRefreshVersion}`
                : "main-menu"
            }
            view={mainMenuView}
            initialAppId={lastOpenedApp}
            onAppOpen={setLastOpenedApp}
            pathname={currentPathname}
            onNavigate={navigateToMainMenu}
            onNavigatePath={navigateToMainMenuPath}
            onClose={closeMainMenu}
            onOpenSettings={() => navigateToSettings("menu")}
            maintenanceModeActive={maintenanceModeActive}
            localSettings={kioskSettings?.canUnlock}
            nativeContentSuspended={nativeContentSuspended}
            livePhotoHuntTaskId={livePhotoHuntTaskId}
            onPhotoHuntClose={() => {
              setLivePhotoHuntTaskId(null);
              if (callState.phase === "active") restoreCall();
              navigateToMainMenu("menu");
            }}
          />
        </DeferredScreen>
      ) : null}
      {/*  <TakeYourPills /> */}
    </QuietHoursContext.Provider>
    </BookCardContext.Provider>
  );
}

export default function Wrapper() {
  return (
    <Provider store={store}>
      <AssignmentGuard />
      <DeviceAddressProvider>
        <CalendarWebhookProvider>
          <GlobalProvider>
            <DeviceControlProvider>
              <ButtonSounds />
              <SpotifyPlaybackProvider>
                <VideoCallProvider>
                  <WrapperContent />
                </VideoCallProvider>
              </SpotifyPlaybackProvider>
            </DeviceControlProvider>
          </GlobalProvider>
        </CalendarWebhookProvider>
      </DeviceAddressProvider>
    </Provider>
  );
}
