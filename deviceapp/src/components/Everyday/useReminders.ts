import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import { useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import type { GlobalInfo } from "../Wrapper/GlobalProvider";

const reminder = z.object({
  key: z.string().max(120),
  title: z.string().max(600),
  at: z.number().int(),
  expires: z.number().int(),
});
type Reminder = z.infer<typeof reminder>;
const changes = new EventTarget();
const memory = new Map<string, Reminder[]>();
const empty: Reminder[] = [];

function subscribe(listener: () => void) {
  changes.addEventListener("change", listener);
  return () => changes.removeEventListener("change", listener);
}

function read(scope: string) {
  if (!scope) return empty;
  if (!memory.has(scope)) {
    try {
      const loaded = z.array(reminder).parse(JSON.parse(localStorage.getItem(scope) || "[]"));
      memory.set(
        scope,
        loaded.filter((item) => item.expires > Date.now()),
      );
    } catch {
      memory.set(scope, empty);
    }
  }
  return memory.get(scope) ?? empty;
}

export function useReminders() {
  const { data } = useGetPairedDeviceIdentityQuery();
  const scope = data?.patientId ? "omat.everyday." + data.id + "." + data.patientId : "";
  const items = useSyncExternalStore(subscribe, () => read(scope));
  const update = useCallback(
    (key: string, value?: Omit<Reminder, "key">) => {
      if (!scope) return;
      const next = read(scope).filter((item) => item.key !== key && item.expires > Date.now());
      if (value) next.push({ ...value, key });
      memory.set(scope, next);
      try {
        localStorage.setItem(scope, JSON.stringify(next));
      } catch {
        /* Session only. */
      }
      changes.dispatchEvent(new Event("change"));
    },
    [scope],
  );
  return { scope, items, update };
}

export function notificationBusy(info?: GlobalInfo) {
  return !!info?.status && !["empty", "idle", "not-listening"].includes(info.status);
}
