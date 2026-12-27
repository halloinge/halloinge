import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibleButton, ContentNavigation, ScreenState } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import styles from "./newsApp.module.scss";

export default function NewsWebsite({ url, source, suspended, onReturn }: {
  url: string; source: string; suspended: boolean; onReturn: () => void;
}) {
  const t = useDeviceText();
  const bridge = window.avatarmedikiShell?.newsReader;
  const hostRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<EmbeddedAppShellState>({ phase: "loading", message: "Webseite wird geladen …" });
  const failed = useCallback(() => setState({ phase: "error", message: "Die Webseite konnte nicht geladen werden." }), []);
  useEffect(() => {
    if (!bridge) return;
    const unsubscribe = bridge.onState(setState);
    return () => { unsubscribe(); void bridge.close().catch(() => undefined); };
  }, [bridge]);
  useEffect(() => bridge?.onBack(onReturn), [bridge, onReturn]);
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!bridge || !host) return;
    if (suspended || state.phase === "error") {
      void bridge.hide().catch(() => undefined);
      return;
    }
    let active = true;
    let frame = 0;
    const layout = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { x, y, width, height } = host.getBoundingClientRect();
        void bridge.show({ url, bounds: { x, y, width, height } }).then(value => {
          if (active) setState(value);
        }).catch(() => { if (active) failed(); });
      });
    };
    const observer = new ResizeObserver(layout);
    observer.observe(host);
    window.addEventListener("resize", layout);
    layout();
    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener("resize", layout);
      cancelAnimationFrame(frame);
      void bridge.hide().catch(() => undefined);
    };
  }, [bridge, url, suspended, state.phase, attempt, failed]);
  const move = useCallback(async (direction: 1 | -1) => {
    try { await bridge?.scroll(direction); } catch { failed(); }
    return { message: direction === 1 ? "Weiter im Artikel." : "Vorheriger Abschnitt." };
  }, [bridge, failed]);
  useRegisterActiveAppControls({
    id: "news", label: `Webseite von ${source}`,
    back: () => { onReturn(); return { message: "Die Meldung wird wieder angezeigt." }; },
    next: () => move(1), previous: () => move(-1),
    next_page: () => move(1), previous_page: () => move(-1),
    getState: () => ({ screen: "website", source, status: state.phase }),
  });
  return (
    <section className={styles.website} aria-label={`Originalartikel von ${source}`}>
      <p className={styles.websiteStatus} role="status">
        {state.phase === "ready" ? `Webseite von ${source} · Oben links zurück zur Meldung` : state.message}
      </p>
      <div ref={hostRef} className={styles.websiteHost}>
        {state.phase === "error" ? <ScreenState kind="offline" title="Webseite nicht erreichbar"
          description={t("Du kannst es erneut versuchen oder zur Meldung zurückkehren.")}
          action={<AccessibleButton role="enter" onClick={() => {
            void bridge?.close().then(() => { setState({ phase: "loading", message: "Webseite wird geladen …" }); setAttempt(value => value + 1); }).catch(failed);
          }}>Erneut versuchen</AccessibleButton>} /> : null}
      </div>
      <ContentNavigation
        ariaLabel="Im Originalartikel blättern"
        statusTitle={source}
        status={<span>Originalartikel</span>}
        previousAriaLabel="Vorherigen Abschnitt lesen"
        nextAriaLabel="Weiterlesen"
        onPrevious={() => void move(-1)}
        onNext={() => void move(1)}
        previousDisabled={state.phase !== "ready"}
        nextDisabled={state.phase !== "ready"}
      />
    </section>
  );
}
