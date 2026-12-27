import { useSyncExternalStore } from "react";
import { outboxFor, pendingChanged, type Resource } from "./pendingChanges";

function subscribe(update: () => void) {
  window.addEventListener(pendingChanged, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(pendingChanged, update);
    window.removeEventListener("storage", update);
  };
}

export function usePendingChange(patient: string | null | undefined, resource: Resource) {
  return useSyncExternalStore(subscribe, () => patient ? outboxFor(patient).value(resource) : undefined);
}
