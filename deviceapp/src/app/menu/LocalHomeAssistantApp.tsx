import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibleButton, ReturnButton } from "@/components/DeviceUI";
import HomeAssistantApp from "@/components/MainMenu/HomeAssistantApp";
import styles from "./localHomeAssistantApp.module.scss";

export default function LocalHomeAssistantApp({ onReturn, suspended }: {
  onReturn: () => void;
  suspended: boolean;
}) {
  const bridge = window.avatarmedikiShell?.homeAssistant;
  const [showControls, setShowControls] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<EmbeddedAppShellState>({ phase: "idle", message: "Home Assistant wird geladen …" });
  const failed = useCallback(() => setState({ phase: "error", message: "Home Assistant ist nicht erreichbar. Bitte erneut versuchen." }), []);

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.getState().then(value => { if (active) setState(value); }).catch(() => { if (active) failed(); });
    const unsubscribe = bridge.onState(setState);
    return () => { active = false; unsubscribe(); };
  }, [bridge, failed]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !bridge) return;
    if (suspended || state.phase === "error") {
      void bridge.hide().catch(() => undefined);
      return;
    }
    let frame = 0;
    const layout = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const { x, y, width, height } = host.getBoundingClientRect();
        void bridge.show({ x, y, width, height }).catch(failed);
      });
    };
    const observer = new ResizeObserver(layout);
    observer.observe(host);
    window.addEventListener("resize", layout);
    layout();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", layout);
      window.cancelAnimationFrame(frame);
      void bridge.hide().catch(() => undefined);
    };
  }, [bridge, failed, suspended, state.phase, showControls]);

  return (
    <main className={styles.app}>
      <div className={styles.toolbar}>
        <ReturnButton onReturn={showControls ? () => setShowControls(false) : onReturn} inline />
        {bridge?.snapshot && !showControls && (
          <AccessibleButton onClick={() => setShowControls(true)}>Hallo Inge steuern</AccessibleButton>
        )}
        <span role="status">{state.phase === "ready" ? "Home Assistant" : state.message}</span>
        {!showControls && state.phase === "error" && (
          <AccessibleButton onClick={() => { void bridge?.reload().then(setState).catch(failed); }}>
            Erneut versuchen
          </AccessibleButton>
        )}
      </div>
      {showControls ? <HomeAssistantApp /> : <div ref={hostRef} className={styles.host} aria-label="Home Assistant Oberfläche" />}
    </main>
  );
}
