import { usagePrefix } from "./assistantDays";
import { getDeviceCredential, type DeviceCredential } from "./devicePairing";

const PROFILE_KEY = "inge.offline-profile.v1";
export const PHOTO_CACHE = "inge.offline-photos.v1";
type Profile = Pick<DeviceCredential, "deviceId" | "pairedAt"> & { patientId: string; syncedAt: number };

function pairedProfile(raw: string | null, credential: DeviceCredential | null): Profile | null {
  if (!raw || !credential) return null;
  try {
    const value: Profile = JSON.parse(raw);
    if (!value || typeof value.patientId !== "string" || !value.patientId ||
        value.deviceId !== credential.deviceId || value.pairedAt !== credential.pairedAt ||
        !Number.isFinite(value.syncedAt)) return null;
    return value;
  } catch {
    return null;
  }
}

export function matchingProfile(raw: string | null, credential: DeviceCredential | null, now: number) {
  const profile = pairedProfile(raw, credential);
  if (!profile || profile.syncedAt > now || now - profile.syncedAt > 86400000) return null;
  return profile.patientId;
}

export function accessDenied(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("status" in error)) return false;
  const status = "originalStatus" in error ? error.originalStatus : error.status;
  return status === 401 || status === 403;
}

export function offlinePatient() {
  try {
    return matchingProfile(localStorage.getItem(PROFILE_KEY), getDeviceCredential(), Date.now());
  } catch {
    return null;
  }
}

export function forgetOfflineProfile() {
  if (typeof caches !== "undefined") void caches.delete(PHOTO_CACHE).catch(() => {});
  try {
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem("inge.pending.v1");
    localStorage.removeItem("inge.skipped-meetings.v1");
    localStorage.removeItem("avatarmediki.calendar.entries-cache.v1");
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("avatarmediki.calendar.reminder-acknowledgements.v1:") ||
          key.startsWith(usagePrefix) || key.startsWith("inge.book.") || key.startsWith("inge.episode.")) localStorage.removeItem(key);
    }
  } catch { /* Storage can be disabled. */ }
}

export function rememberProfile(patientId: string | null) {
  const credential = getDeviceCredential();
  if (!credential) return;
  if (!patientId) {
    forgetOfflineProfile();
    return;
  }
  const { deviceId, pairedAt } = credential;
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    // A long outage suspends offline access. Once the server confirms the same
    // pairing, retain outstanding confirmations until they can be delivered.
    if (raw && pairedProfile(raw, credential)?.patientId !== patientId) forgetOfflineProfile();
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ deviceId, pairedAt, patientId, syncedAt: Date.now() }));
  } catch { /* Continue online without the offline fallback. */ }
}
