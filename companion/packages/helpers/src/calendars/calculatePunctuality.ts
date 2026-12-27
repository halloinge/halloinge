import {
  closestIndexTo,
  differenceInHours,
  differenceInMinutes,
  format,
  isPast,
  setHours,
  setMinutes,
} from "date-fns";
import { intakeTimePunctualityLookUp } from "./intakeTimePunctualityLookUp";
import { getTrayCaseNumber } from "../trayLayout";
import type { TrayLayoutMode } from "../trayLayout";

/**
 * Represents a calendar event.
 */
export interface CalendarEvent {
  date: string | Date;
  bake: boolean;
  intakeTime?: string | Date;
  intake?: {
    status?: string;
  };
}

/**
 * Represents a single IoT device event.
 */
export interface IoTDeviceEvent {
  EventMessage?: {
    off?: number;
  };
  EventTimestamp: string | Date;
}

/**
 * Data returned from IoT devices query.
 */
export interface IoTDevicesQueryData {
  message?: IoTDeviceEvent[];
}

/**
 * Parameters for calculatePunctuality function.
 */
export interface CalculatePunctualityParams {
  date: string | Date;
  events: CalendarEvent[];
  className?: string;
  dayTimeIndex: number;
  liveTray?: any;
  time?: string;
  iotDevicesQueryData?: IoTDevicesQueryData;
  trayStyle?: boolean;
  trayDate?: string | Date;
  caseNumber?: number;
  trayLayoutMode?: TrayLayoutMode;
  trayWindowStart?: string | Date;
  // activeUserTimezone?: string; // TODO: Add when implemented
}
/**
 * Calculates punctuality for medication intake events.
 * @param params - The parameters for calculation.
 * @returns An object with punctuality and related data.
 */
export default function calculatePunctuality({
  date,
  events,
  caseNumber,
  dayTimeIndex,
  time,
  iotDevicesQueryData,
  trayLayoutMode,
  trayWindowStart,
}: CalculatePunctualityParams) {
  let difference: number | null = null;
  let result: IoTDeviceEvent | null = null;
  let intakeTime: string | null = null;

  const eventsOnlyBaked = events.filter((e) => e.bake === true);

  // Check if any event is baked and in the past
  const eventsOnlyBakedAndPast = eventsOnlyBaked.filter((d) =>
    isPast(new Date(d.date))
  );

  const caseDate = eventsOnlyBakedAndPast[0] // Past dates
    ? eventsOnlyBakedAndPast[0]?.date
    : events[0]?.date // Future dates
    ? events[0]?.date
    : date && time
    ? setMinutes(
        setHours(new Date(date), Number(time.split(":")[0])),
        Number(time.split(":")[1])
      )
    : date;

  const caseDateValue: Date =
    typeof caseDate === "string" ? new Date(caseDate) : caseDate;

  const trayCaseNumber = caseNumber
    ? caseNumber
    : getTrayCaseNumber({
        date: caseDateValue,
        intakeIndex: dayTimeIndex,
        layoutMode: trayLayoutMode,
        trayWindowStart,
      });

  const trayCaseStores = iotDevicesQueryData?.message
    ? iotDevicesQueryData.message.filter(
        (s) => s.EventMessage?.off == trayCaseNumber
      )
    : [];

  const trayCaseStoresOnlySameDay = trayCaseStores.filter(
    (s) =>
      Math.abs(differenceInHours(caseDateValue, new Date(s.EventTimestamp))) <
      24
  );

  let eventTimeStamp: Date | undefined = undefined;

  if (events.length > 0) {
    const iotIntakeClosestIndex = closestIndexTo(
      caseDateValue,
      trayCaseStoresOnlySameDay.map((e) =>
        typeof e.EventTimestamp === "string"
          ? new Date(e.EventTimestamp)
          : e.EventTimestamp
      )
    );

    result = trayCaseStoresOnlySameDay[iotIntakeClosestIndex];

    // If manual intake time set, use the intake time
    if (eventsOnlyBaked.length > 0 && eventsOnlyBaked[0].intakeTime) {
      eventTimeStamp = new Date(eventsOnlyBaked[0].intakeTime);
    }

    // If we found a result in the IoT intakes, calculate the difference
    if (result) {
      eventTimeStamp = new Date(result.EventTimestamp);
    }

    if (eventTimeStamp) {
      difference = differenceInMinutes(eventTimeStamp, caseDateValue);
      intakeTime = format(eventTimeStamp, "HH:mm", {
        // TODO: Check local timezone timeZone: activeUserTimezone,
      });
    }
  }

  let punctualityKey: string = "noaction";

  if (eventsOnlyBaked.length > 0) {
    // Check past

    if (isPast(caseDateValue)) {
      if (
        /*Math.abs(difference) > 60 || */ difference === undefined ||
        Math.abs(difference) > 360
      )
        punctualityKey = "unpunctual";
      if (Math.abs(difference) <= 360) punctualityKey = "slightlyUnpunctual";
      if (Math.abs(difference) < 30) punctualityKey = "punctual";
      if (difference === null) punctualityKey = "unpunctual";
      if (
        differenceInMinutes(new Date(), caseDateValue) < 60 &&
        difference === undefined
      )
        punctualityKey = "waitingForIntake";
    }
    // Check future
    else {
      if (Math.abs(difference) <= 60) punctualityKey = "slightlyUnpunctual";
      if (Math.abs(difference) < 30) punctualityKey = "punctual";
      if (difference === null) punctualityKey = "noaction";
    }
  }

  if (eventsOnlyBaked[0]?.intake?.status === "taken") punctualityKey = "taken";

  const punctuality = intakeTimePunctualityLookUp({
    punctualityKey: punctualityKey,
    difference,
    intakeTime: eventTimeStamp /* TODO: Check if working result?.EventTimestamp
      ? new Date(result.EventTimestamp)
      : undefined,*/,
    caseDate,
  });

  return {
    punctuality,
    eventsOnlyBaked,
    caseDate,
    punctualityKey,
    trayCaseStoresOnlySameDay,
    trayCaseStores,
    trayCaseNumber,
    intakeTime,
    difference,
    result,
  };
}
