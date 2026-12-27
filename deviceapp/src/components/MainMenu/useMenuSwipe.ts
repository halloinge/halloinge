import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/useReducedMotion";

/** Keep native touch/trackpad scrolling and button/controller navigation in sync. */
export function useMenuSwipe(
  enabled: boolean,
  page: number,
  pageCount: number,
  onSelectPage: (page: number) => void,
  swipeGestures: boolean,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef({ page, pageCount, onSelectPage });

  useLayoutEffect(() => {
    selectionRef.current = { page, pageCount, onSelectPage };
  });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !viewport) return;
    let timer: ReturnType<typeof setTimeout>;
    let touching = false;
    const settle = () => {
      if (touching || !viewport.clientWidth) return;
      const selection = selectionRef.current;
      const next = Math.max(0, Math.min(selection.pageCount - 1,
        Math.round(viewport.scrollLeft / viewport.clientWidth)));
      if (next !== selection.page) selection.onSelectPage(next);
    };
    const scheduleSettle = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, 180);
    };
    const touchStart = () => { touching = true; };
    const touchEnd = () => { touching = false; scheduleSettle(); };
    const nativeScrollEnd = Reflect.has(viewport, "onscrollend");
    viewport.addEventListener("scrollend", settle);
    if (!nativeScrollEnd) {
      viewport.addEventListener("scroll", scheduleSettle, { passive: true });
      viewport.addEventListener("touchstart", touchStart, { passive: true });
      viewport.addEventListener("touchend", touchEnd, { passive: true });
      viewport.addEventListener("touchcancel", touchEnd, { passive: true });
    }
    // Restore the remembered page on returning from an app and on resize.
    let width = viewport.clientWidth;
    viewport.scrollTo({ left: selectionRef.current.page * width, behavior: "instant" });
    const observer = new ResizeObserver(() => {
      if (viewport.clientWidth === width) return;
      width = viewport.clientWidth;
      viewport.scrollTo({ left: selectionRef.current.page * width, behavior: "instant" });
    });
    observer.observe(viewport);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      viewport.removeEventListener("scrollend", settle);
      viewport.removeEventListener("scroll", scheduleSettle);
      viewport.removeEventListener("touchstart", touchStart);
      viewport.removeEventListener("touchend", touchEnd);
      viewport.removeEventListener("touchcancel", touchEnd);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || swipeGestures || !viewport) return;
    // A remotely disabled gesture must not leave the menu between pages.
    viewport.scrollTo({
      left: selectionRef.current.page * viewport.clientWidth,
      behavior: "instant",
    });
  }, [enabled, swipeGestures]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !viewport) return;
    viewport.scrollTo({
      left: page * viewport.clientWidth,
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    });
  }, [enabled, page, pageCount]);

  return viewportRef;
}
