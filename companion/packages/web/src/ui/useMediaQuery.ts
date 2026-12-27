import { useMemo, useSyncExternalStore } from "react";

export function useMediaQuery(query: string) {
  const store = useMemo(() => {
    const media = typeof window !== "undefined" ? window.matchMedia?.(query) : undefined;
    return {
      matches: () => media?.matches ?? false,
      subscribe(notify: () => void) {
        media?.addEventListener("change", notify);
        return () => media?.removeEventListener("change", notify);
      },
    };
  }, [query]);
  return useSyncExternalStore(store.subscribe, store.matches, () => false);
}
