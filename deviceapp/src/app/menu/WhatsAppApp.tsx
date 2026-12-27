import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconMessages } from "@tabler/icons-react";
import { AppIcon, ReturnButton, ScreenState } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import styles from "./whatsappApp.module.scss";

export default function WhatsAppApp({
  onReturn,
  suspended = false,
}: {
  onReturn: () => void;
  suspended?: boolean;
}) {
  const t = useDeviceText();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const whatsapp = window.avatarmedikiShell?.whatsapp;
  const isAndroidShell = Boolean(window.AvatarMediKiAndroid);
  const [shellState, setShellState] = useState<WhatsAppShellState | null>(null);

  useEffect(() => {
    if (!whatsapp) return;
    let active = true;
    void whatsapp.getState().then((state) => {
      if (active) setShellState(state);
    });
    const unsubscribe = whatsapp.onState(setShellState);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [whatsapp]);

  useRegisterActiveAppControls({
    id: "whatsapp",
    label: "WhatsApp",
    actions: whatsapp
      ? [
          {
            id: "reload",
            description: "Lädt den eingebetteten WhatsApp-Bereich neu.",
            endAssistantSession: true,
            execute: async () => {
              const state = await whatsapp.reload();
              setShellState(state);
              return state.phase === "error"
                ? {
                    ok: false as const,
                    error: { code: "reload_failed", message: state.message },
                  }
                : { message: "WhatsApp wurde neu geladen." };
            },
          },
        ]
      : [],
    getState: () => ({
      embedded: Boolean(whatsapp),
      phase: shellState?.phase || (whatsapp ? "loading" : "unavailable"),
      message: shellState?.message || null,
    }),
  });

  const showWebContents = useCallback(() => {
    const host = hostRef.current;
    if (!host || !whatsapp) return;
    const bounds = host.getBoundingClientRect();
    void whatsapp
      .show({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      })
      .catch(() => undefined);
  }, [whatsapp]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !whatsapp) return;
    if (suspended) {
      void whatsapp.hide().catch(() => undefined);
      return;
    }

    let animationFrame = 0;
    const scheduleBoundsUpdate = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(showWebContents);
    };
    const observer = new ResizeObserver(scheduleBoundsUpdate);
    observer.observe(host);
    window.addEventListener("resize", scheduleBoundsUpdate);
    scheduleBoundsUpdate();

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scheduleBoundsUpdate);
      window.cancelAnimationFrame(animationFrame);
      void whatsapp.hide().catch(() => undefined);
    };
  }, [showWebContents, suspended, whatsapp]);

  return (
    <main className={styles.whatsappApp}>
      <header className={styles.toolbar}>
        <ReturnButton onReturn={onReturn} inline />
        <div className={styles.brand}>
          <span className={styles.brandIcon} aria-hidden="true">
            <AppIcon icon={IconMessages} />
          </span>
          <strong className={styles.brandTitle}>WhatsApp</strong>
        </div>
      </header>

      {whatsapp ? (
        <div
          ref={hostRef}
          className={styles.webContentsHost}
          aria-label="Eingebettetes WhatsApp Web"
        />
      ) : (
        <ScreenState
          kind="info"
          icon={<AppIcon icon={IconMessages} />}
          title={
            isAndroidShell
              ? "WhatsApp ist in der Android-App nicht eingebettet"
              : "WhatsApp kann in diesem Browser nicht eingebettet werden"
          }
          description={
            isAndroidShell
              ? t("Nutze auf diesem Gerät die installierte WhatsApp-App.")
              : t("Öffne diese Ansicht in der Hallo Inge Desktop-App. Dort wird WhatsApp in einem eigenen, sicheren Browserbereich angezeigt.")
          }
        />
      )}
    </main>
  );
}
