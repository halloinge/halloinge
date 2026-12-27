import { useLayoutEffect, useRef } from "react";
import { clearDeviceCredential } from "@/lib/devicePairing";
import { useGetDeviceSettingsQuery, useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import { accessDenied, forgetOfflineProfile, offlinePatient } from "@/lib/offlineProfile";

export default function AssignmentGuard() {
  const identity = useGetPairedDeviceIdentityQuery();
  const settings = useGetDeviceSettingsQuery();
  // A device can start with cached photos before the first successful handshake.
  const previousAssignment = useRef<string | null | undefined>(offlinePatient() ?? undefined);
  useLayoutEffect(() => {
    if (accessDenied(identity.error) || accessDenied(settings.error)) {
      forgetOfflineProfile();
      clearDeviceCredential();
      window.location.reload();
      return;
    }
    const current = identity.currentData?.patientId;
    if (current === undefined || identity.isError) return;
    if (previousAssignment.current !== undefined && current !== previousAssignment.current) {
      // Discard active streams, object URLs and all profile-specific in-memory state.
      forgetOfflineProfile();
      window.location.reload();
    }
    previousAssignment.current = current;
  }, [identity.currentData, identity.error, identity.isError, settings.error]);

  return null;
}
