import { useSyncExternalStore } from "react";

export const REDUCED_MOTION_ATTRIBUTE = "data-reduced-motion";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion() {
  return (
    document.documentElement.hasAttribute(REDUCED_MOTION_ATTRIBUTE) ||
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

function subscribe(onChange: () => void) {
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [REDUCED_MOTION_ATTRIBUTE],
  });
  mediaQuery.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    mediaQuery.removeEventListener("change", onChange);
  };
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
