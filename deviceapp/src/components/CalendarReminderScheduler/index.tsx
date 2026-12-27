import { outboxFor, pendingChanged } from "@/lib/pendingChanges";
import { MEETING_CHANGE, isSkipped, meetingOccurrence } from "./meetingSkip";
import { accessDenied, offlinePatient, rememberProfile } from "@/lib/offlineProfile";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { calendarReceipts } from "./calendarReceipts";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  acknowledgeCalendarReminder,
  calendarEntriesFromSnapshot,
  selectDueCalendarReminder,
  type CalendarReminderAcknowledgements,
} from "@/lib/calendarEvents";
import type { DeviceCalendarEntry, DeviceSettings } from "@/lib/devicePairing";
import {
  useGetDeviceSettingsQuery,
  useGetPairedDeviceIdentityQuery,
} from "@/store/deviceSettingsApi";
import { useGlobal } from "../Wrapper/GlobalProvider";
import {
  CALENDAR_REMINDER_SOURCE,
  calendarReminderDetails,
  calendarReminderDisplayDecision,
  isCalendarReminderInfo,
  loadCalendarReminderAcknowledgements,
  loadCalendarSnapshot,
  saveCalendarReminderAcknowledgements,
  saveCalendarSnapshot,
  type CalendarReminderStorage,
} from "./calendarReminderScheduler";

const CHECK_INTERVAL_MS = 30_000;

const EMPTY_CALENDAR_ENTRIES: readonly DeviceCalendarEntry[] = [];
const EMPTY_ACKNOWLEDGEMENTS: CalendarReminderAcknowledgements = {};

type PatientCalendarState = {
  patientId: string | null;
  entries: DeviceCalendarEntry[];
};

type PatientAcknowledgementsState = {
  patientId: string | null;
  acknowledgements: CalendarReminderAcknowledgements;
};

function browserStorage(): CalendarReminderStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function calendarEntriesFromSettings(
  settings: DeviceSettings | null | undefined
): DeviceCalendarEntry[] | null {
  if (!settings || !Array.isArray(settings.calendar?.entries)) return null;
  return calendarEntriesFromSnapshot(settings.calendar.entries);
}

export default function CalendarReminderScheduler() {
  const { activeIntakeTime, globalInfo, setGlobalInfo } = useGlobal();
  const { data: pairedDeviceIdentity, error: identityError, fulfilledTimeStamp: identityTime } = useGetPairedDeviceIdentityQuery(
    undefined,
    {
      pollingInterval: 60_000,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
  );
  const denied = accessDenied(identityError);
  const patientId = denied ? null : identityError ? offlinePatient() : pairedDeviceIdentity?.patientId?.trim() || null;
  useLayoutEffect(() => {
    if (denied) rememberProfile(null);
    else if (!identityError && pairedDeviceIdentity !== undefined) {
      rememberProfile(pairedDeviceIdentity?.patientId ?? null);
    }
  }, [denied, pairedDeviceIdentity, identityError, identityTime]);
  const patientIdRef = useRef<string | null>(patientId);
  patientIdRef.current = patientId;

  const { data: deviceSettings, isError: settingsFailed, fulfilledTimeStamp, refetch: refetchDeviceSettings } =
    useGetDeviceSettingsQuery(undefined, {
      skip: patientId === null,
      pollingInterval: 60_000,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    });

  const [trustedSettingsPatientId, setTrustedSettingsPatientId] = useState<
    string | null
  >(null);
  const [calendarState, setCalendarState] = useState<PatientCalendarState>({
    patientId: null,
    entries: [],
  });
  const [acknowledgementsState, setAcknowledgementsState] =
    useState<PatientAcknowledgementsState>({
      patientId: null,
      acknowledgements: {},
    });
  const [nowTimestamp, setNowTimestamp] = useState(() => Date.now());

  const acceptSettingsForPatient = useCallback(
    (
      requestedPatientId: string,
      settings: DeviceSettings | null | undefined
    ) => {
      if (patientIdRef.current !== requestedPatientId || settings?.assignedPatientId !== requestedPatientId) return false;
      const entries = calendarEntriesFromSettings(settings);
      if (!entries) return false;

      setTrustedSettingsPatientId(requestedPatientId);
      setCalendarState({ patientId: requestedPatientId, entries });
      saveCalendarSnapshot(browserStorage(), requestedPatientId, entries);
      return true;
    },
    []
  );

  const refreshSettingsForPatient = useCallback(
    async (requestedPatientId: string) => {
      try {
        const settings = await refetchDeviceSettings().unwrap();
        acceptSettingsForPatient(requestedPatientId, settings);
      } catch {
        // Retain the last patient-matching cache while the API is unavailable.
      }
    },
    [acceptSettingsForPatient, refetchDeviceSettings]
  );

  useLayoutEffect(() => {
    setTrustedSettingsPatientId(null);
    setCalendarState({
      patientId,
      entries: patientId
        ? loadCalendarSnapshot(browserStorage(), patientId)?.entries || []
        : [],
    });
    setAcknowledgementsState({
      patientId,
      acknowledgements: patientId
        ? loadCalendarReminderAcknowledgements(browserStorage(), patientId)
        : {},
    });
    setGlobalInfo((current) =>
      isCalendarReminderInfo(current) ? undefined : current
    );
  }, [patientId, setGlobalInfo]);

  useEffect(() => {
    if (!patientId) return;
    void refreshSettingsForPatient(patientId);
  }, [patientId, refreshSettingsForPatient]);

  useEffect(() => {
    // A polling retry may be the first successful request after an offline
    // start, even without an "online" event (for example after an API outage).
    if (!patientId || settingsFailed || deviceSettings?.assignedPatientId !== patientId) return;
    acceptSettingsForPatient(patientId, deviceSettings);
  }, [
    acceptSettingsForPatient,
    deviceSettings,
    patientId,
    settingsFailed,
  ]);

  useEffect(() => {
    const checkNow = () => setNowTimestamp(Date.now());
    const refreshCurrentPatient = () => {
      checkNow();
      const currentPatientId = patientIdRef.current;
      if (currentPatientId) {
        void refreshSettingsForPatient(currentPatientId);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshCurrentPatient();
    };

    const intervalId = window.setInterval(checkNow, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener(MEETING_CHANGE, checkNow);
    window.addEventListener(pendingChanged, checkNow);
    window.addEventListener("online", refreshCurrentPatient);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener(MEETING_CHANGE, checkNow);
      window.removeEventListener(pendingChanged, checkNow);
      window.removeEventListener("online", refreshCurrentPatient);
    };
  }, [refreshSettingsForPatient]);

  const entries =
    calendarState.patientId === patientId
      ? calendarState.entries
      : EMPTY_CALENDAR_ENTRIES;
  const acknowledgements =
    acknowledgementsState.patientId === patientId
      ? acknowledgementsState.acknowledgements
      : EMPTY_ACKNOWLEDGEMENTS;
  // Successful settings refreshes retry confirmations after an outage. Server-side
  // upserts preserve the first acknowledgement, even after a lost response.
  useEffect(() => {
    if (!patientId || patientId !== trustedSettingsPatientId || !fulfilledTimeStamp ||
        deviceSettings?.assignedPatientId !== patientId || acknowledgementsState.patientId !== patientId) return;
    const controller = new AbortController();
    const receipts = calendarReceipts(entries, acknowledgements);
    void fetch("/api/device-pairing/calendar-receipts", {
      method: "POST",
      headers: pairedDeviceHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ patientId, receipts }),
      signal: controller.signal,
    }).catch(() => { /* Keep the patient-scoped local record for the next sync. */ });
    return () => controller.abort();
  }, [patientId, trustedSettingsPatientId, deviceSettings, fulfilledTimeStamp,
    entries, acknowledgements, acknowledgementsState.patientId]);

  useEffect(() => {
    if (!patientId || patientId !== trustedSettingsPatientId || !fulfilledTimeStamp ||
        deviceSettings?.assignedPatientId !== patientId) return;
    void outboxFor(patientId).flush().then(changed => {
      if (changed && patientIdRef.current === patientId) void refreshSettingsForPatient(patientId);
    }).catch(() => { /* Storage may be disabled. */ });
  }, [patientId, trustedSettingsPatientId, deviceSettings, fulfilledTimeStamp, refreshSettingsForPatient]);

  const dueReminder = useMemo(
    () =>
      patientId
        ? selectDueCalendarReminder(
            outboxFor(patientId).withMeetingChanges(entries)
              .filter(item => !item.meetingGuests?.length || !isSkipped(meetingOccurrence(item))),
            new Date(nowTimestamp),
            acknowledgements
          )
        : null,
    [acknowledgements, entries, nowTimestamp, patientId]
  );

  const acknowledgeDisplayedReminder = useCallback(
    (reminderPatientId: string, reminderKey: string) => {
      if (patientIdRef.current !== reminderPatientId) {
        setGlobalInfo((current) =>
          isCalendarReminderInfo(current) &&
          current.calendarReminderKey === reminderKey
            ? undefined
            : current
        );
        return;
      }

      setAcknowledgementsState((current) => {
        if (current.patientId !== reminderPatientId) return current;
        const acknowledgements = acknowledgeCalendarReminder(
          current.acknowledgements,
          reminderKey,
          new Date()
        );
        saveCalendarReminderAcknowledgements(
          browserStorage(),
          reminderPatientId,
          acknowledgements
        );
        return { patientId: reminderPatientId, acknowledgements };
      });
      setGlobalInfo((current) =>
        isCalendarReminderInfo(current) &&
        current.calendarReminderPatientId === reminderPatientId &&
        current.calendarReminderKey === reminderKey
          ? undefined
          : current
      );
      setNowTimestamp(Date.now());
    },
    [setGlobalInfo]
  );

  useEffect(() => {
    setGlobalInfo((current) => {
      const decision = calendarReminderDisplayDecision({
        currentInfo: current,
        patientId,
        dueReminder,
        medicationIntakeActive: activeIntakeTime !== null,
      });
      if (decision === "clear") return undefined;
      if (decision === "keep" || !patientId || !dueReminder) return current;

      const reminderPatientId = patientId;
      const reminderKey = dueReminder.key;
      return {
        status: "reminder",
        title: `Terminerinnerung: ${dueReminder.entry.title}`,
        details: calendarReminderDetails(dueReminder.entry),
        sound: "notification.mp3",
        actionLabel: "Verstanden",
        onAction: () =>
          acknowledgeDisplayedReminder(reminderPatientId, reminderKey),
        calendarReminderSource: CALENDAR_REMINDER_SOURCE,
        calendarReminderPatientId: reminderPatientId,
        calendarReminderKey: reminderKey,
      };
    });
  }, [
    acknowledgeDisplayedReminder,
    activeIntakeTime,
    dueReminder,
    globalInfo,
    patientId,
    setGlobalInfo,
  ]);

  useEffect(
    () => () => {
      setGlobalInfo((current) =>
        isCalendarReminderInfo(current) ? undefined : current
      );
    },
    [setGlobalInfo]
  );

  return null;
}
