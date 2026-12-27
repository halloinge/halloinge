import { useCallback, useEffect, useRef, useState } from "react";

export function useCallFullscreen(available: boolean) {
  const [expanded, setExpanded] = useState(false);
  const ownsFullscreen = useRef(false);
  const requestVersion = useRef(0);

  const exit = useCallback(() => {
    requestVersion.current += 1;
    setExpanded(false);
    if (ownsFullscreen.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    ownsFullscreen.current = false;
  }, []);

  useEffect(() => {
    if (!available) exit();
  }, [available, exit]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (ownsFullscreen.current && !document.fullscreenElement) {
        ownsFullscreen.current = false;
        setExpanded(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      requestVersion.current += 1;
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      if (ownsFullscreen.current && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      ownsFullscreen.current = false;
    };
  }, []);

  const toggle = useCallback(async () => {
    if (expanded) {
      exit();
      return;
    }
    if (!available) return;
    setExpanded(true);
    // A modal dialog cannot itself enter browser fullscreen. Expand the page;
    // the dialog stays in its top layer. CSS also covers mobile webviews where
    // the Fullscreen API is unavailable or denied.
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    const version = ++requestVersion.current;
    ownsFullscreen.current = true;
    try {
      await document.documentElement.requestFullscreen();
      if (version !== requestVersion.current && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      ownsFullscreen.current = false;
    }
  }, [available, expanded, exit]);

  return { expanded, toggle, exit };
}
