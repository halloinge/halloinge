import { useLayoutEffect, useRef, useState } from "react";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { DeviceShortcuts, AccessibleButton, ReturnButton, ScreenState, ScreenTitle } from "@/components/DeviceUI";
import { useExternalControllerEnabled } from "@/lib/useExternalControllerEnabled";
import { useInvokeMarketplaceMutation } from "@/store/marketplaceApi";
import type { FrameInstallation } from "./contract";
import { mountFrame, type FrameControl } from "./sandbox/host";
import styles from "./marketplace.module.scss";

type Props = { app: FrameInstallation; onReturn: () => void };

export default function FrameScreen({ app, onReturn }: Props) {
  const { installationId, digest, appId, package: pkg } = app;
  const { html, css, script } = pkg.device;
  const allowed = pkg.manifest.permissions.device.includes("backend.invoke");
  const frame = useRef<HTMLIFrameElement>(null);
  const channel = useRef<ReturnType<typeof mountFrame> | null>(null);
  const back = useRef(onReturn);
  const [failed, setFailed] = useState(false);
  const [invoke] = useInvokeMarketplaceMutation();
  const controller = useExternalControllerEnabled();

  useLayoutEffect(() => {
    back.current = onReturn;
  }, [onReturn]);

  useLayoutEffect(() => {
    if (!frame.current || failed) return;
    let active: ReturnType<typeof invoke> | undefined;
    const run = async (payload: unknown) => {
      active = invoke({ appId, input: { installationId, digest, payload } });
      try {
        return (await active.unwrap()).result;
      } finally {
        active = undefined;
      }
    };
    channel.current = mountFrame(frame.current, {
      view: { type: "iframe", html, css, script },
      surface: "device",
      controller,
      invoke: allowed ? run : undefined,
      onBack: () => back.current(),
      onError: () => setFailed(true),
    });
    return () => {
      channel.current?.close();
      channel.current = null;
      active?.abort();
    };
  }, [appId, installationId, digest, html, css, script, allowed, controller, failed, invoke]);

  const control = (action: FrameControl) => {
    channel.current?.control(action);
    return { message: "Auswahl in der App." };
  };
  useRegisterActiveAppControls({
    id: "installed_frame",
    label: "Community-App",
    back: () => {
      onReturn();
      return { message: "Zurück zum Hauptmenü." };
    },
    ...(controller && !failed ? {
      previous: () => control("previous"),
      next: () => control("next"),
    } : {}),
  });

  return (
    <main className={styles.screen}>
      <header className={styles.header}>
        <ReturnButton inline onReturn={onReturn} ariaLabel="Zurück zum Hauptmenü" />
        <ScreenTitle><bdi>{pkg.manifest.name}</bdi></ScreenTitle>
      </header>
      {failed ? (
        <ScreenState kind="error" title="Diese App konnte die Aktion nicht ausführen."
          action={<AccessibleButton role="enter" onClick={() => setFailed(false)}>App neu starten</AccessibleButton>} />
      ) : (
        <>
          <p className={styles.frameNotice}>Community-App · Keine Zugangsdaten eingeben.</p>
          <iframe ref={frame} className={styles.frame} title={pkg.manifest.name}
            sandbox="allow-scripts" referrerPolicy="no-referrer" />
          <DeviceShortcuts
            previous={() => control("previous")}
            next={() => control("next")}
            enter={() => control("select")}
          />
        </>
      )}
    </main>
  );
}
