import { useDeviceToday } from "@/lib/useDeviceToday";
import { deviceDateKey } from "@/lib/deviceDate";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  type ReactNode,
  useContext,
  useMemo,
  useState,
  useEffect,
} from "react";
import { CalendarWebhookContext } from "../CalendarsUpdate/context";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import type { IntakeDisplayState } from "../MedicationIntake/intakePresentation";
import {
  GlobalContext,
  type GlobalInfo,
  type AuthProfile,
  type GlobalSettings,
  type VoiceChatController,
  type Device,
  type CalendarEntry,
} from "./GlobalContext";

const INITIAL_VOICE_CHAT_CONTROLLER: VoiceChatController = {
  purpose: "medication",
  autoStartSignal: 0,
  startRequestSignal: 0,
  stopRequestSignal: 0,
  isRecording: false,
  isConnecting: false,
  isWaiting: false,
  isSpeaking: false,
  isAssistantTurnActive: false,
  listenAfterAssistantOnly: true,
  conversationHistory: [],
  lastUserText: null,
  lastAiText: null,
  conclusion: null,
  error: null,
};

const GLOBAL_SETTINGS_STORAGE_KEY = "avatarmediki.globalSettings";
const AUTH_MODE = runtimeConfig.authMode;
const IS_MEMO_API_KEY_AUTH_MODE = AUTH_MODE === "memo-api-key";

function readStoredGlobalSettings(): GlobalSettings | undefined {
  if (typeof window === "undefined") return undefined;

  try {
    const storedSettings = window.localStorage.getItem(
      GLOBAL_SETTINGS_STORAGE_KEY
    );
    if (!storedSettings) return undefined;
    const settings = JSON.parse(storedSettings) as GlobalSettings;
    if ((settings.detectionSettingsVersion || 0) < 2) {
      const medication = settings.detectionDeveloperSettings?.medicationIntake;
      if (medication?.samplingRateFps === 10) {
        settings.detectionDeveloperSettings = {
          ...settings.detectionDeveloperSettings,
          medicationIntake: {
            ...medication,
            samplingRateFps: 15,
          },
        };
      }
      settings.detectionSettingsVersion = 2;
    }
    return settings;
  } catch {
    return undefined;
  }
}

function isSameLocalDay(timestamp: string | undefined, referenceDate: Date, timeZone: string) {
  if (!timestamp) return false;

  const entryDate = new Date(timestamp);
  if (Number.isNaN(entryDate.getTime())) {
    return false;
  }

  return deviceDateKey(entryDate, timeZone) === referenceDate.toISOString().slice(0, 10);
}

function pickRoles(profile: AuthProfile | null): string[] {
  if (!profile) return [];
  const roleClaimKeys = [
    "https://halloinge.com/roles",
    "https://avatarmediki/roles",
    "roles",
  ];
  for (const key of roleClaimKeys) {
    const value = profile[key];
    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === "string");
    }
    if (typeof value === "string") {
      return value
        .split(",")
        .map((role) => role.trim())
        .filter(Boolean);
    }
  }
  return [];
}

export function GlobalProvider({ children }: { children: ReactNode }) {
  const { timeZone } = useAppTimeZone();
  const today = useDeviceToday(timeZone);
  const { refreshVersion } = useContext(CalendarWebhookContext);

  const [globalInfo, setGlobalInfo] = useState<GlobalInfo | undefined>();
  const [globalSettings, setGlobalSettings] = useState<
    GlobalSettings | undefined
  >(readStoredGlobalSettings);
  const [settingsImageAnalysisContent, setSettingsImageAnalysisContent] =
    useState<ReactNode>();
  const [settingsCameraContent, setSettingsCameraContent] =
    useState<ReactNode>();
  const [cameraActive, setCameraActive] = useState(false);
  const [voiceChatController, setVoiceChatController] =
    useState<VoiceChatController>(INITIAL_VOICE_CHAT_CONTROLLER);
  const [settingsDeepAiResult, setSettingsDeepAiResult] = useState<
    any | null
  >();

  useEffect(() => {
    if (typeof window === "undefined" || !globalSettings) return;

    try {
      window.localStorage.setItem(
        GLOBAL_SETTINGS_STORAGE_KEY,
        JSON.stringify(globalSettings),
      );
    } catch {
      // ignore storage write failures
    }
  }, [globalSettings]);

  const [intakeTimes, setIntakeTimes] = useState<number[] | undefined>();
  const [activeIntakeTime, setActiveIntakeTime] = useState<number | null>(null);
  const [intakeDisplay, setIntakeDisplay] = useState<IntakeDisplayState | null>(null);


  const { data: pairedDeviceIdentity } = useGetPairedDeviceIdentityQuery(
    undefined,
    {
      pollingInterval: 60_000,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    },
  );
  const patientId = pairedDeviceIdentity?.patientId || "";
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [lastIntakeIso, setLastIntakeIso] = useState<string | null>(null);
  const [calendarEntries, setCalendarEntries] = useState<CalendarEntry[]>([]);
  const todayEntries = useMemo(
    () => calendarEntries.filter((entry) => isSameLocalDay(entry.date, today, timeZone)),
    [calendarEntries, today, timeZone],
  );

  useEffect(() => {
    if (IS_MEMO_API_KEY_AUTH_MODE) return;

    let mounted = true;
    const loadProfile = async () => {
      try {
        const response = await fetch("/auth/profile", { cache: "no-store" });
        if (!response.ok) {
          if ([401, 403, 500].includes(response.status)) {
            const returnTo = `${window.location.pathname}${window.location.search}`;
            const loginUrl = new URL("/auth/login", window.location.origin);
            loginUrl.searchParams.set("returnTo", returnTo);
            loginUrl.searchParams.set("prompt", "login");
            window.location.assign(`${loginUrl.pathname}${loginUrl.search}`);
          }
          return;
        }
        const data = (await response.json()) as AuthProfile;
        if (mounted) setProfile(data);
      } catch {
        // ignore
      }
    };
    loadProfile();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setDevices([]);
    if (!patientId) return;
    let mounted = true;
    const loadDevices = async () => {
      try {
        const params = new URLSearchParams({ patient: patientId });
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const response = await fetch(`/api/proxy/devices?${params}`, {
          cache: "no-store",
          headers: pairedDeviceHeaders(),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!response.ok) return;
        const data = (await response.json()) as
          | Device[]
          | { results?: Device[]; devices?: Device[] };
        if (mounted) {
          let deviceList: Device[] = [];
          if (Array.isArray(data)) deviceList = data;
          else if (data.results) deviceList = data.results;
          else if (data.devices) deviceList = data.devices;
          setDevices(deviceList);
        }
      } catch {
        // ignore
      }
    };
    loadDevices();
    return () => {
      mounted = false;
    };
  }, [patientId]);

  useEffect(() => {
    setLastIntakeIso(null);
    setCalendarEntries([]);
    if (!patientId) return;
    let mounted = true;
    const loadCalendars = async () => {
      try {
        const referenceDate = new Date();
        const params = new URLSearchParams({
          patient: patientId,
          sortBy: "date:desc",
          limit: "500",
        });
        const requestUrl = `/api/proxy/calendars?${params}`;

        const response = await fetch(requestUrl, {
          cache: "no-store",
          headers: pairedDeviceHeaders(),
        });
        const rawData = (await response.json()) as
          | CalendarEntry[]
          | {
              results?: CalendarEntry[];
              items?: CalendarEntry[];
              data?: CalendarEntry[];
              [key: string]: unknown;
            };

        let results: CalendarEntry[] = [];
        if (Array.isArray(rawData)) {
          results = rawData;
        } else if (Array.isArray(rawData.results)) {
          results = rawData.results;
        } else if (Array.isArray(rawData.items)) {
          results = rawData.items;
        } else if (Array.isArray(rawData.data)) {
          results = rawData.data;
        }

        if (!response.ok) {
          return;
        }

        const now = referenceDate.getTime();
        const latestPast = results.find((entry) => {
          const timestamp = entry.intake?.time || entry.date;
          if (!timestamp) return false;
          return new Date(timestamp).getTime() <= now;
        });

        if (mounted) {
          setLastIntakeIso(
            latestPast?.intake?.time || latestPast?.date || null,
          );
          setCalendarEntries(results);
        }
      } catch {
        // ignore
      }
    };
    loadCalendars();
    return () => {
      mounted = false;
    };
  }, [patientId, refreshVersion]);

  const roles = useMemo(() => pickRoles(profile), [profile]);
  const displayName = profile?.name || profile?.nickname || "User";
  const patientNameFromDevice =
    devices.length > 0 && devices[0].patientData
      ? `${devices[0].patientData.meta?.firstName || ""} ${
          devices[0].patientData.meta?.lastName || ""
        }`.trim()
      : null;
  const anaboxSmartDevice = devices.find((d) => d.kind === "anabox-smart");
  const anaboxSmartLastIntake = lastIntakeIso
    ? new Date(lastIntakeIso).toLocaleString("de-DE", { timeZone })
    : null;

  /* useEffect(() => {
    //Wait 5seconds and set intake times
    const fetchIntakeTimes = async () => {
      //Simulate fetch with timeout
      await new Promise((resolve) => setTimeout(resolve, 100));
      setIntakeTimes([Date.now() + 2000]);
      console.log("Intake times fetched and set.");
    };
    fetchIntakeTimes();
  }, []);*/


  useEffect(() => {
    //  console.log("Intake times updated:", intakeTimes);
    if (!intakeTimes) return;

    const timeouts: ReturnType<typeof setTimeout>[] = [];

    intakeTimes.forEach((time: number) => {
      const now = Date.now();
      const delay = time - now;

      if (delay > 0) {
        const timeout = setTimeout(() => {
          console.log(
            "Intake time is now:",
            new Date(time).toLocaleTimeString(),
          );
          setActiveIntakeTime(time);
        }, delay);

        timeouts.push(timeout);
      }
    });

    return () => {
      timeouts.forEach((timeout) => clearTimeout(timeout));
    };
  }, [intakeTimes]);

  return (
    <GlobalContext.Provider
      value={{
        globalInfo,
        setGlobalInfo,
        setGlobalSettings,
        globalSettings,
        settingsImageAnalysisContent,
        setSettingsImageAnalysisContent,
        settingsCameraContent,
        setSettingsCameraContent,
        cameraActive,
        setCameraActive,
        voiceChatController,
        setVoiceChatController,
        settingsDeepAiResult,
        setSettingsDeepAiResult,
        intakeTimes,
        activeIntakeTime,
        setIntakeTimes,
        setActiveIntakeTime,
        intakeDisplay: intakeDisplay?.patientId === patientId ? intakeDisplay : null,
        setIntakeDisplay,
        patientId,
        profile,
        displayName,
        roles,
        devices,
        lastIntakeIso,
        calendarEntries,
        todayEntries,
        patientNameFromDevice,
        anaboxSmartDevice,
        anaboxSmartLastIntake,
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
}
