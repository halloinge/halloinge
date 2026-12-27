import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { useDeviceTimeZone } from "./deviceTimeZone";

/** One settings subscription for every patient-facing date/time consumer. */
export function useAppTimeZone() {
  const { data } = useGetDeviceSettingsQuery(undefined, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  return useDeviceTimeZone(data?.clock?.timeZone);
}
