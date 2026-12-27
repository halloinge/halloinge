import { useDeviceTimeZone } from "@/lib/deviceTimeZone";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  completeDailyRoutineOccurrence,
  dailyRoutinesFromSnapshot,
  parseDailyRoutineOccurrenceState,
  parsePendingDailyRoutineResponses,
  selectDueDailyRoutine,
  serializeDailyRoutineOccurrenceState,
  serializePendingDailyRoutineResponses,
  snoozeDailyRoutineOccurrence,
  type DailyRoutineOccurrenceState,
  type PendingDailyRoutineResponse,
} from "@/lib/dailyRoutines";
import {
  submitDailyRoutineResponse,
  type DeviceDailyRoutine,
  type DeviceSettings,
} from "@/lib/devicePairing";
import {
  useGetDeviceSettingsQuery,
  useGetPairedDeviceIdentityQuery,
} from "@/store/deviceSettingsApi";
import { useGlobal, type GlobalInfo } from "../Wrapper/GlobalProvider";

const CHECK_INTERVAL_MS = 15_000;
const RETRY_INTERVAL_MS = 60_000;
const SNAPSHOT_KEY = "avatarmediki.daily-routines.snapshot.v1";
const STATE_KEY_PREFIX = "avatarmediki.daily-routines.state.v1:";
const QUEUE_KEY_PREFIX = "avatarmediki.daily-routines.queue.v1:";
const DAILY_ROUTINE_SOURCE = "daily-routine-scheduler";

type RoutineSnapshot = {
  patientId: string;
  savedAt: string;
  timeZone: string | null;
  entries: DeviceDailyRoutine[];
};

type RoutineInfo = GlobalInfo & {
  dailyRoutineSource: typeof DAILY_ROUTINE_SOURCE;
  dailyRoutinePatientId: string;
  dailyRoutineOccurrenceKey: string;
  dailyRoutinePresentation: "home" | "overlay";
  dailyRoutineKind: DeviceDailyRoutine["kind"];
  dailyRoutineTitle: string;
};

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function patientStorageKey(prefix: string, patientId: string): string {
  return `${prefix}${encodeURIComponent(patientId)}`;
}

function isRoutineInfo(value: GlobalInfo | undefined): value is RoutineInfo {
  return (
    value?.dailyRoutineSource === DAILY_ROUTINE_SOURCE &&
    typeof value.dailyRoutinePatientId === "string" &&
    typeof value.dailyRoutineOccurrenceKey === "string" &&
    (value.dailyRoutinePresentation === "home" ||
      value.dailyRoutinePresentation === "overlay")
  );
}

function loadSnapshot(patientId: string): RoutineSnapshot | null {
  const storage = browserStorage();
  if (!storage) return null;
  try {
    const value = JSON.parse(storage.getItem(SNAPSHOT_KEY) || "null") as unknown;
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !("patientId" in value) ||
      value.patientId !== patientId ||
      !("savedAt" in value) ||
      typeof value.savedAt !== "string" ||
      !Number.isFinite(Date.parse(value.savedAt)) ||
      !("entries" in value)
    ) {
      return null;
    }
    const timeZone =
      "timeZone" in value && typeof value.timeZone === "string"
        ? value.timeZone
        : null;
    return {
      patientId,
      savedAt: new Date(value.savedAt).toISOString(),
      timeZone,
      entries: dailyRoutinesFromSnapshot(value.entries),
    };
  } catch {
    return null;
  }
}

function saveSnapshot(
  patientId: string,
  entries: readonly DeviceDailyRoutine[],
  timeZone: string | null
) {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(
      SNAPSHOT_KEY,
      JSON.stringify({
        patientId,
        savedAt: new Date().toISOString(),
        timeZone,
        entries: dailyRoutinesFromSnapshot(entries),
      })
    );
  } catch {
    // The synchronized in-memory settings remain usable for this session.
  }
}

function loadOccurrenceState(patientId: string): DailyRoutineOccurrenceState {
  const storage = browserStorage();
  if (!storage) return {};
  try {
    return parseDailyRoutineOccurrenceState(
      storage.getItem(patientStorageKey(STATE_KEY_PREFIX, patientId))
    );
  } catch {
    return {};
  }
}

function saveOccurrenceState(
  patientId: string,
  state: DailyRoutineOccurrenceState
) {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(
      patientStorageKey(STATE_KEY_PREFIX, patientId),
      serializeDailyRoutineOccurrenceState(state)
    );
  } catch {
    // Keep the in-memory acknowledgement even if persistent storage is full.
  }
}

function loadPendingResponses(patientId: string): PendingDailyRoutineResponse[] {
  const storage = browserStorage();
  if (!storage) return [];
  try {
    return parsePendingDailyRoutineResponses(
      storage.getItem(patientStorageKey(QUEUE_KEY_PREFIX, patientId))
    );
  } catch {
    return [];
  }
}

function savePendingResponses(
  patientId: string,
  responses: readonly PendingDailyRoutineResponse[]
) {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(
      patientStorageKey(QUEUE_KEY_PREFIX, patientId),
      serializePendingDailyRoutineResponses(responses)
    );
  } catch {
    // A later response may retry while this page remains open.
  }
}

function routinesFromSettings(settings: DeviceSettings | null | undefined) {
  if (!settings || !Array.isArray(settings.dailyRoutines?.entries)) return null;
  return {
    entries: dailyRoutinesFromSnapshot(settings.dailyRoutines.entries),
    timeZone: settings.clock?.timeZone || null,
  };
}

export default function DailyRoutineScheduler() {
  const { activeIntakeTime, globalInfo, setGlobalInfo } = useGlobal();
  const { data: identity } = useGetPairedDeviceIdentityQuery(undefined, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const patientId = identity?.patientId?.trim() || null;
  const patientIdRef = useRef(patientId);
  patientIdRef.current = patientId;
  const { data: settings, refetch } = useGetDeviceSettingsQuery(undefined, {
    skip: patientId === null,
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const [snapshot, setSnapshot] = useState<RoutineSnapshot | null>(null);
  const [occurrenceState, setOccurrenceState] =
    useState<DailyRoutineOccurrenceState>({});
  const [nowTimestamp, setNowTimestamp] = useState(() => Date.now());
  const flushInProgressRef = useRef(false);

  const acceptSettings = useCallback(
    (requestedPatientId: string, value: DeviceSettings | null | undefined) => {
      if (patientIdRef.current !== requestedPatientId) return false;
      const normalized = routinesFromSettings(value);
      if (!normalized) return false;
      const next: RoutineSnapshot = {
        patientId: requestedPatientId,
        savedAt: new Date().toISOString(),
        ...normalized,
      };
      setSnapshot(next);
      saveSnapshot(requestedPatientId, next.entries, next.timeZone);
      return true;
    },
    []
  );

  const refreshSettings = useCallback(
    async (requestedPatientId: string) => {
      try {
        acceptSettings(requestedPatientId, await refetch().unwrap());
      } catch {
        // Keep the last patient-matching offline snapshot.
      }
    },
    [acceptSettings, refetch]
  );

  const flushPending = useCallback(async (requestedPatientId: string) => {
    if (
      flushInProgressRef.current ||
      patientIdRef.current !== requestedPatientId
    ) {
      return;
    }
    flushInProgressRef.current = true;
    try {
      let pending = loadPendingResponses(requestedPatientId);
      while (pending.length && patientIdRef.current === requestedPatientId) {
        const [next, ...remaining] = pending;
        try {
          const { occurrenceKey: _occurrenceKey, ...response } = next;
          await submitDailyRoutineResponse(response);
          pending = remaining;
          savePendingResponses(requestedPatientId, pending);
        } catch {
          break;
        }
      }
    } finally {
      flushInProgressRef.current = false;
    }
  }, []);

  useLayoutEffect(() => {
    setSnapshot(patientId ? loadSnapshot(patientId) : null);
    setOccurrenceState(patientId ? loadOccurrenceState(patientId) : {});
    setGlobalInfo((current) =>
      isRoutineInfo(current) ? undefined : current
    );
  }, [patientId, setGlobalInfo]);

  useEffect(() => {
    if (!patientId) return;
    void refreshSettings(patientId);
    void flushPending(patientId);
  }, [flushPending, patientId, refreshSettings]);

  useEffect(() => {
    if (patientId && settings) acceptSettings(patientId, settings);
  }, [acceptSettings, patientId, settings]);

  useEffect(() => {
    const tick = () => setNowTimestamp(Date.now());
    const refreshAndFlush = () => {
      tick();
      const currentPatient = patientIdRef.current;
      if (!currentPatient) return;
      void refreshSettings(currentPatient);
      void flushPending(currentPatient);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refreshAndFlush();
    };
    const checkId = window.setInterval(tick, CHECK_INTERVAL_MS);
    const retryId = window.setInterval(() => {
      const currentPatient = patientIdRef.current;
      if (currentPatient) void flushPending(currentPatient);
    }, RETRY_INTERVAL_MS);
    window.addEventListener("online", refreshAndFlush);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(checkId);
      window.clearInterval(retryId);
      window.removeEventListener("online", refreshAndFlush);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [flushPending, refreshSettings]);

  const currentSnapshot = snapshot?.patientId === patientId ? snapshot : null;
  const { timeZone } = useDeviceTimeZone(currentSnapshot?.timeZone);
  const due = useMemo(
    () =>
      currentSnapshot
        ? selectDueDailyRoutine(
            currentSnapshot.entries,
            new Date(nowTimestamp),
            timeZone,
            occurrenceState
          )
        : null,
    [currentSnapshot, nowTimestamp, occurrenceState, timeZone]
  );

  const complete = useCallback(
    (option: { id: string; label: string }) => {
      if (!patientId || !due || !currentSnapshot) return;
      const respondedAt = new Date();
      const nextState = completeDailyRoutineOccurrence(
        occurrenceState,
        due.key,
        respondedAt
      );
      setOccurrenceState(nextState);
      saveOccurrenceState(patientId, nextState);
      const pending: PendingDailyRoutineResponse = {
        occurrenceKey: due.key,
        routineId: due.routine.id,
        kind: due.routine.kind,
        title: due.routine.title,
        prompt: due.routine.prompt,
        occurrenceDate: due.occurrenceDate,
        scheduledTime: due.routine.time,
        timeZone,
        response: option,
        respondedAt: respondedAt.toISOString(),
      };
      savePendingResponses(patientId, [
        ...loadPendingResponses(patientId).filter(
          (entry) => entry.occurrenceKey !== due.key
        ),
        pending,
      ]);
      setGlobalInfo((current) =>
        isRoutineInfo(current) &&
        current.dailyRoutineOccurrenceKey === due.key
          ? undefined
          : current
      );
      setNowTimestamp(Date.now());
      void flushPending(patientId);
    }, [
      currentSnapshot,
      timeZone,
      due,
      flushPending,
      occurrenceState,
      patientId,
      setGlobalInfo,
    ]
  );

  const snooze = useCallback(() => {
    if (!patientId || !due || !due.routine.snoozeMinutes) return;
    const nextState = snoozeDailyRoutineOccurrence(
      occurrenceState,
      due.key,
      new Date(Date.now() + due.routine.snoozeMinutes * 60_000)
    );
    setOccurrenceState(nextState);
    saveOccurrenceState(patientId, nextState);
    setGlobalInfo((current) =>
      isRoutineInfo(current) &&
      current.dailyRoutineOccurrenceKey === due.key
        ? undefined
        : current
    );
    setNowTimestamp(Date.now());
  }, [due, occurrenceState, patientId, setGlobalInfo]);

  const openDetails = useCallback(() => {
    if (!patientId || !due) return;
    const actions: NonNullable<GlobalInfo["actions"]> = [
      ...due.routine.responseOptions.map((option) => ({
        label: option.label,
        onAction: () => complete(option),
        kind: "primary" as const,
      })),
      ...(due.routine.snoozeMinutes
        ? [
            {
              label: `In ${due.routine.snoozeMinutes} Minuten`,
              onAction: snooze,
              kind: "secondary" as const,
            },
          ]
        : []),
    ];
    setGlobalInfo((current) => {
      if (
        !isRoutineInfo(current) ||
        current.dailyRoutinePatientId !== patientId ||
        current.dailyRoutineOccurrenceKey !== due.key
      ) {
        return current;
      }
      return {
        status: due.routine.kind === "check_in" ? "question" : "reminder",
        title: due.routine.prompt,
        details: `${due.routine.title}\nGeplant für ${due.routine.time} Uhr`,
        actions,
        dailyRoutineSource: DAILY_ROUTINE_SOURCE,
        dailyRoutinePatientId: patientId,
        dailyRoutineOccurrenceKey: due.key,
        dailyRoutinePresentation: "overlay",
        dailyRoutineKind: due.routine.kind,
        dailyRoutineTitle: due.routine.title,
      };
    });
  }, [complete, due, patientId, setGlobalInfo, snooze]);

  useEffect(() => {
    setGlobalInfo((current) => {
      if (isRoutineInfo(current)) {
        if (
          activeIntakeTime !== null ||
          !patientId ||
          !due ||
          current.dailyRoutinePatientId !== patientId ||
          current.dailyRoutineOccurrenceKey !== due.key
        ) {
          return undefined;
        }
        return current;
      }
      if (activeIntakeTime !== null || !patientId || !due) return current;
      if (
        current?.status &&
        !["empty", "idle", "not-listening", "scene"].includes(current.status)
      ) {
        return current;
      }

      return {
        status: due.routine.kind === "check_in" ? "question" : "reminder",
        title:
          due.routine.kind === "check_in"
            ? "Ein Check-in ist offen"
            : "Eine Erinnerung ist offen",
        sound: "notification.mp3",
        actionLabel:
          due.routine.kind === "check_in"
            ? "Frage öffnen"
            : "Erinnerung öffnen",
        onAction: openDetails,
        dailyRoutineSource: DAILY_ROUTINE_SOURCE,
        dailyRoutinePatientId: patientId,
        dailyRoutineOccurrenceKey: due.key,
        dailyRoutinePresentation: "home",
        dailyRoutineKind: due.routine.kind,
        dailyRoutineTitle: due.routine.title,
      };
    });
  }, [
    activeIntakeTime,
    due,
    globalInfo,
    openDetails,
    patientId,
    setGlobalInfo,
  ]);

  useEffect(
    () => () => {
      setGlobalInfo((current) =>
        isRoutineInfo(current) ? undefined : current
      );
    },
    [setGlobalInfo]
  );

  return null;
}
