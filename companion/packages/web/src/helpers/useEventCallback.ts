import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const useCommitEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Let a long-lived event handler call the latest committed callback without
// restarting the subscription when a parent supplies a new inline function.
export function useEventCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
) {
  const latest = useRef(callback);
  useCommitEffect(() => {
    latest.current = callback;
  }, [callback]);
  return useCallback((...args: Args) => latest.current(...args), []);
}
