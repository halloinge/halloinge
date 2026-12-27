import { useEffect, useRef } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Button } from "ui/Primitives";
import styles from "./connect.module.scss";

export default function Camera({ read, cancel }: {
  read: (text: string) => void;
  cancel: (reason?: string) => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let stream: MediaStream | undefined;
    let controls: IScannerControls | undefined;
    let closed = false;
    const stop = () => {
      closed = true;
      controls?.stop();
      stream?.getTracks().forEach(track => track.stop());
    };
    const leave = () => {
      if (!closed) {
        stop();
        cancel();
      }
    };
    const hide = () => { if (document.hidden) leave(); };
    const start = async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (closed) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        });
        if (closed) return stop();
        stream.getVideoTracks()[0].onended = leave;
        controls = await new BrowserQRCodeReader().decodeFromStream(stream, preview.current!, result => {
          if (result && !closed) {
            stop();
            read(result.getText());
          }
        });
        if (closed) stop();
      } catch {
        if (closed) return;
        stop();
        cancel("Die Kamera ist nicht verfügbar. Erlaube den Kamerazugriff oder füge den Link vom Gerät ein.");
      }
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    void start();
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [read, cancel]);
  return <>
    <p>Halte die Kamera so, dass der ganze QR-Code im Bild ist.</p>
    <video className={styles.camera} ref={preview} autoPlay muted playsInline aria-label="Kameravorschau" />
    <Button kind="secondary" onClick={() => cancel()}>Abbrechen</Button>
  </>;
}
