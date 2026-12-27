import { useEffect, useLayoutEffect, useRef } from "react";
import { createAppAutoUpdate, UPDATE_COOLDOWN_MS, UPDATE_POLL_MS } from "./appAutoUpdate";
import { hasAppUpdateBlocker } from "./appUpdateBlockers";
import { DEVICE_CONTROLLER_INPUT_EVENT } from "./controllerInput";

const RELOAD_KEY = "avatarmediki.app-update.last-reload";

function documentIsBusy() {
  if (document.activeElement?.matches("input, textarea, select, [contenteditable='true']")) return true;
  if ([...document.querySelectorAll("[role='dialog'], [role='alertdialog'], [aria-modal='true']")]
    .some(element => element.getClientRects().length > 0)) return true;
  return [...document.querySelectorAll("audio, video")]
    .some(element => {
      const media = element as HTMLMediaElement;
      // Muted background camera previews are deliberately allowed.
      return !media.paused && !media.ended && !media.muted;
    }) || window.speechSynthesis?.speaking === true;
}

export function useAppAutoUpdate(allowed: boolean) {
  const allowedRef = useRef(false);
  const monitorRef = useRef<ReturnType<typeof createAppAutoUpdate> | null>(null);
  useLayoutEffect(() => {
    allowedRef.current = allowed;
    // A fresh quiet period is required after any protected activity ends.
    monitorRef.current?.activity();
  }, [allowed]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const controller = new AbortController();
    const request = (url: string) => fetch(url, {
      cache: "no-store", redirect: "error",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    });
    const monitor = createAppAutoUpdate({
      buildId: __APP_BUILD_ID__,
      now: () => performance.now(),
      isSafe: () => allowedRef.current && navigator.onLine &&
        ["/", "/menu"].includes(window.location.pathname.replace(/\/+$/, "") || "/") &&
        !hasAppUpdateBlocker() && !documentIsBusy(),
      fetchVersion: async () => {
        const response = await request("/app-version.json");
        if (!response.ok) throw new Error("Version unavailable");
        return response.json();
      },
      verifyPage: async buildId => {
        const response = await request(window.location.pathname + window.location.search);
        if (!response.ok) return false;
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        return page.querySelector("meta[name='app-build-id']")?.getAttribute("content") === buildId;
      },
      reserveReload: () => {
        try {
          const lastReload = Number(window.sessionStorage.getItem(RELOAD_KEY));
          if (Date.now() - lastReload < UPDATE_COOLDOWN_MS) return false;
          window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          return true;
        } catch {
          // Without durable loop protection, keep the current page running.
          return false;
        }
      },
      reload: () => window.location.reload(),
    });
    monitorRef.current = monitor;
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "input", "focus", "online", "offline", DEVICE_CONTROLLER_INPUT_EVENT];
    events.forEach(event => window.addEventListener(event, monitor.activity, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", monitor.activity);
    const idleTimer = window.setInterval(monitor.sample, 1_000);
    const pollTimer = window.setInterval(() => void monitor.check(), UPDATE_POLL_MS);
    void monitor.check();
    return () => {
      monitor.stop();
      monitorRef.current = null;
      controller.abort();
      window.clearInterval(idleTimer);
      window.clearInterval(pollTimer);
      events.forEach(event => window.removeEventListener(event, monitor.activity, true));
      document.removeEventListener("visibilitychange", monitor.activity);
    };
  }, []);
}
