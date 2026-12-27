import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AccessibleButton, StatusIndicator, Pressable } from "@/components/DeviceUI";
import { createScreenPowerController, type ScreenPowerState } from "@/lib/screenPower";
import { cameraActivity } from "@/lib/cameraActivity";
import styles from "./screenPower.module.scss";

type ScreenPowerProps = {
  visible: boolean;
  wakeRequested: boolean;
  reserveAssistantSpace?: boolean;
  scheduled: boolean;
  showClock: boolean;
  timeZone: string;
};

function NightClock({ timeZone }: { timeZone: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(interval);
  }, []);
  return <time className={styles.clock}>
    {now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone })}
  </time>;
}

export default function ScreenPower({
  visible, wakeRequested, reserveAssistantSpace = false, scheduled, showClock, timeZone,
}: ScreenPowerProps) {
  const cameraActive = useSyncExternalStore(cameraActivity.subscribe, cameraActivity.getSnapshot);
  const keepAwake = wakeRequested || cameraActive;
  const [state, setState] = useState<ScreenPowerState>({ off: false, busy: false, error: null });
  const [night, setNight] = useState<"idle" | "sleep" | "clock">("idle");
  const dark = state.off || night !== "idle";
  const controller = useRef<ReturnType<typeof createScreenPowerController> | null>(null);
  const wakeSurface = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const power = createScreenPowerController(window.avatarmedikiShell?.power, setState);
    controller.current = power;
    // A renderer reload returns to a usable display, independently of the
    // preference assigned to the physical power button.
    void power.setOff(false);
    const interval = window.setInterval(() => void power.sync(), 500);
    return () => { clearInterval(interval); controller.current = null; void power.dispose(); };
  }, []);

  useEffect(() => {
    if (keepAwake && state.off) void controller.current?.setOff(false);
  }, [keepAwake, state.off]);

  useEffect(() => {
    if (!scheduled || keepAwake) {
      // Only undo a scheduled blank. A manual blank may last past breakfast.
      if (night === "sleep" && state.off && !keepAwake) void controller.current?.setOff(false);
      setNight("idle");
      return;
    }
    if (night === "sleep") {
      // The native helper may consume touch itself, then report a wake via sync().
      if (!state.off && !state.busy && !state.error) setNight(showClock ? "clock" : "idle");
      return;
    }
    if (state.off || state.busy) return;
    const sleep = () => {
      setNight("sleep");
      void controller.current?.setOff(true);
    };
    if (night === "clock") {
      const timer = window.setTimeout(sleep, 15_000);
      return () => window.clearTimeout(timer);
    }
    // Never cut off a person who is still using the tablet.
    let timer: number;
    const postpone = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sleep, 60_000);
    };
    postpone();
    window.addEventListener("pointerdown", postpone, true);
    window.addEventListener("keydown", postpone, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", postpone, true);
      window.removeEventListener("keydown", postpone, true);
    };
  }, [scheduled, keepAwake, night, state.off, state.busy, state.error, showClock]);

  const wake = useCallback(() => {
    if (night === "clock") setNight("idle");
    else if (night === "sleep" && state.error) setNight(showClock ? "clock" : "idle");
    if (state.off) void controller.current?.setOff(false);
  }, [night, showClock, state.error, state.off]);

  useEffect(() => {
    if (!dark) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    wakeSurface.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus.current?.isConnected && document.activeElement === document.body) {
        previousFocus.current.focus({ preventScroll: true });
      }
    };
  }, [dark]);

  useEffect(() => {
    if (!dark) return;
    // Intercept in capture phase, before controller shortcuts or hidden app actions.
    const key = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      // Native/gamepad controller shortcuts emit only a synthetic keydown.
      if (event.type === "keyup" || !event.isTrusted) wake();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
    };
  }, [dark, wake]);

  return <>
    {visible && !dark && !keepAwake ? <div className={`${styles.control} ${reserveAssistantSpace ? styles.besideAssistant : ""}`}>
      {state.error ? <StatusIndicator kind="error" announce>{state.error}</StatusIndicator> : null}
      <AccessibleButton className={styles.button} onClick={() => void controller.current?.setOff(true)} busy={state.busy}>
        Bildschirm ausschalten
      </AccessibleButton>
    </div> : null}
    {dark ? createPortal(<Pressable ref={wakeSurface} type="button" className={styles.darkScreen}
      aria-label={night === "sleep" && showClock ? "Uhr anzeigen" : night === "clock" ? undefined : "Berühren, um Bildschirm zu aktivieren"}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => { event.preventDefault(); event.stopPropagation(); wake(); }}>
      {night === "clock" ? <span className={styles.clockPanel}>
        <NightClock timeZone={timeZone} />
        <span className={styles.wakeHint}>Bildschirm einschalten</span>
      </span> : night === "idle" ? <span className={styles.wakeHint}>Berühren, um Bildschirm zu aktivieren</span> : null}
    </Pressable>, document.body) : null}
  </>;
}
