import { deviceKindHasFeature } from "./deviceList";
import {
  dayTimeListLookup,
  dayTimeListLookup1intaketimes,
  dayTimeListLookup3intaketimes,
  dayTimeListLookup5intaketimes,
  dayTimeListLookup7intaketimes,
  dayTimeListLookupSmart7Intakes4Days,
  dayTimeListLookupStationaer,
} from "./dayTimeListLookup";
import { isSmart7Intakes4DaysDevice } from "./trayLayout";

export default function withDates({ device, user, organization, show }: any) {
  const kind = device?.kind;

  const dayTimeListLookupOfDevice = isSmart7Intakes4DaysDevice(device)
    ? dayTimeListLookupSmart7Intakes4Days
    : deviceKindHasFeature("intakes7", kind)
      ? dayTimeListLookup7intaketimes
      : deviceKindHasFeature("intakes5", kind)
        ? dayTimeListLookup5intaketimes
        : deviceKindHasFeature("intakes3", kind)
          ? dayTimeListLookup3intaketimes
          : deviceKindHasFeature("intakes1", kind)
            ? dayTimeListLookup1intaketimes
            : deviceKindHasFeature("stationaer", kind)
              ? dayTimeListLookupStationaer
              : dayTimeListLookup;

  const dayTimeListWithDates = Object.keys(dayTimeListLookupOfDevice).map(
    (e) => {
      const time = user?.meta?.[`intake-${e}`]
        ? user.meta[`intake-${e}`]
        : organization?.meta?.[`intake-${e}`]
          ? organization.meta[`intake-${e}`]
          : dayTimeListLookupOfDevice[e].defaultTime;
      return { ...dayTimeListLookupOfDevice[e], key: e, time };
    },
  );

  const dayTimeListWithDatesFiltered = show
    ? dayTimeListWithDates.filter((e) => e.memo)
    : dayTimeListWithDates;
  return dayTimeListWithDatesFiltered;
}
