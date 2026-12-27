import {
  addDays,
  differenceInCalendarDays,
  getISODay,
  startOfDay,
} from "date-fns";

export const SMART_7_INTAKES_4_DAYS_LAYOUT = "smart7Intakes4Days";
export const DEFAULT_TRAY_LAYOUT = "default";

export type TrayLayoutMode =
  | typeof DEFAULT_TRAY_LAYOUT
  | typeof SMART_7_INTAKES_4_DAYS_LAYOUT;

type DeviceLike = {
  kind?: string;
  meta?: Record<string, any>;
};

type TrayCaseNumberParams = {
  date: Date | string;
  intakeIndex: number;
  layoutMode?: TrayLayoutMode;
  device?: DeviceLike;
  trayWindowStart?: Date | string;
};

type TrayPositionParams = {
  caseNumber: number | string;
  layoutMode?: TrayLayoutMode;
  device?: DeviceLike;
  trayWindowStart?: Date | string;
};

const truthyMetaValue = (value: unknown) =>
  value === true || value === "true" || value === 1 || value === "1";

export const isSmart7Intakes4DaysDevice = (device?: DeviceLike) =>
  device?.kind === "anabox-smart" &&
  truthyMetaValue(device?.meta?.experimentalSmart7Intakes4Days);

export const getTrayLayoutMode = (device?: DeviceLike): TrayLayoutMode =>
  isSmart7Intakes4DaysDevice(device)
    ? SMART_7_INTAKES_4_DAYS_LAYOUT
    : DEFAULT_TRAY_LAYOUT;

const positiveModulo = (value: number, divisor: number) =>
  ((value % divisor) + divisor) % divisor;

const resolveLayoutMode = (
  layoutMode?: TrayLayoutMode,
  device?: DeviceLike,
): TrayLayoutMode => layoutMode || getTrayLayoutMode(device);

export const getTrayCaseNumber = ({
  date,
  intakeIndex,
  layoutMode,
  device,
  trayWindowStart,
}: TrayCaseNumberParams) => {
  const resolvedLayoutMode = resolveLayoutMode(layoutMode, device);
  const caseDate = new Date(date);

  if (resolvedLayoutMode === SMART_7_INTAKES_4_DAYS_LAYOUT) {
    const windowStart = trayWindowStart ? new Date(trayWindowStart) : caseDate;
    const dayOffset = positiveModulo(
      differenceInCalendarDays(startOfDay(caseDate), startOfDay(windowStart)),
      4,
    );

    return dayOffset * 7 + intakeIndex + 1;
  }

  return intakeIndex * 7 + getISODay(caseDate);
};

export const getTrayPositionFromCaseNumber = ({
  caseNumber,
  layoutMode,
  device,
  trayWindowStart,
}: TrayPositionParams) => {
  const resolvedLayoutMode = resolveLayoutMode(layoutMode, device);
  const caseNumberValue = Number(caseNumber);
  const zeroBasedCaseNumber = caseNumberValue - 1;

  if (resolvedLayoutMode === SMART_7_INTAKES_4_DAYS_LAYOUT) {
    const dayOffset = Math.floor(zeroBasedCaseNumber / 7);
    const intakeIndex = positiveModulo(zeroBasedCaseNumber, 7);
    const date = trayWindowStart
      ? addDays(startOfDay(new Date(trayWindowStart)), dayOffset)
      : undefined;

    return {
      dayOffset,
      intakeIndex,
      date,
      isoWeekday: undefined,
    };
  }

  const intakeIndex = Math.floor(zeroBasedCaseNumber / 7);
  const isoWeekday = positiveModulo(zeroBasedCaseNumber, 7) + 1;

  return {
    dayOffset: isoWeekday - 1,
    intakeIndex,
    date: undefined,
    isoWeekday,
  };
};
