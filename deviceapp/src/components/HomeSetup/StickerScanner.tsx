import { useEffect, useRef, useState } from "react";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { Button, ScreenTitle } from "@/components/DeviceUI";
import styles from "./setup.module.scss";

// Process frames on this device. A sticker supplies only a code, never a URL.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

export default function StickerScanner({ onRead, onCancel }: {
  onRead: (code: string) => void; onCancel: (error?: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [hint, setHint] = useState("Kamera startet …");
  const [next, setNext] = useState("");
  const [deviceId, setDeviceId] = useState("");
  useEffect(() => {
    const node = video.current!;
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    let stopped = false;
    let timer: number;
    let stream: MediaStream | undefined;
    const timeout = window.setTimeout(() => onCancel("Kein Aufkleber erkannt. Versuche es erneut oder gib den Einmalcode ein."), 90000);
    const leave = () => { if (document.hidden) onCancel(); };
    document.addEventListener("visibilitychange", leave);
    const error = () => { if (!stopped) onCancel("Kamera nicht verfügbar. Bitte gib den Einmalcode ein."); };
    async function read() {
      if (stopped) return;
      if (node.videoWidth && node.videoHeight && node.readyState >= 2) {
        const width = Math.min(node.videoWidth, 960);
        const height = Math.round(node.videoHeight * width / node.videoWidth);
        context.canvas.width = width;
        context.canvas.height = height;
        context.drawImage(node, 0, 0, width, height);
        const [qr] = await readBarcodes(context.getImageData(0, 0, width, height),
          { formats: ["QRCode"], textMode: "Plain", maxNumberOfSymbols: 1 });
        if (stopped) return;
        const match = qr && /^INGE:1:([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{16})$/.exec(qr.text);
        if (match) return onRead(match[1]);
        if (qr) setHint("Dieser QR-Code passt nicht. Zeige den Aufkleber für Hallo Inge.");
      }
      timer = window.setTimeout(() => void read().catch(error), 200);
    }
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ?
        { deviceId: { exact: deviceId } } : { facingMode: { ideal: "user" } } });
      if (stopped) return stream.getTracks().forEach(track => track.stop());
      node.srcObject = stream;
      const [track] = stream.getVideoTracks();
      track.onended = error;
      await node.play();
      if (stopped) return;
      setHint("Zeige das ganze Quadrat vor der Kamera.");
      void read().catch(error);
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cameras = devices.filter(item => item.kind === "videoinput" && item.deviceId);
      const index = cameras.findIndex(item => item.deviceId === track.getSettings().deviceId);
      if (!stopped && cameras.length > 1) setNext(cameras[(index + 1) % cameras.length].deviceId);
    }
    void start().catch(error);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", leave);
      stream?.getTracks().forEach(track => track.stop());
      node.srcObject = null;
    };
  }, [deviceId, onCancel, onRead]);
  return <>
    <ScreenTitle>Aufkleber scannen</ScreenTitle>
    <video muted playsInline ref={video} className={styles.camera} aria-label="Kameravorschau" />
    <p id="cameraHint" role="status">{hint}</p>
    <div className={styles.actions}>
      {next && <Button kind="secondary" onClick={() => setDeviceId(next)}>Kamera wechseln</Button>}
      <Button kind="secondary" id="cancelScan" onClick={() => onCancel()}>Abbrechen</Button>
    </div>
  </>;
}
