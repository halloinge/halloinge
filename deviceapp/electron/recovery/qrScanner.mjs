/* global window, document, navigator */
import { parseWifiQr } from "./wifiQr.mjs";

// Tracks stay local and are released on success, cancel, switching and teardown.
export function createQrScanner({ video, cameraSelect, onResult, onMessage,
  mediaDevices = navigator.mediaDevices, decode = window.jsQR,
  createCanvas = () => document.createElement("canvas"),
  schedule = (callback) => window.setTimeout(callback, 200), cancel = timer => window.clearTimeout(timer),
} = {}) {
  let generation = 0;
  let stream = null;
  let timer;
  let canvas = null;
  let starting = false;
  function stop() {
    generation++;
    cancel(timer);
    timer = undefined;
    starting = false;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    if (canvas) { canvas.width = 0; canvas.height = 0; canvas = null; }
  }
  function frame(token) {
    if (token !== generation || !stream) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        const scale = Math.min(1, 960 / video.videoWidth);
        canvas ||= createCanvas();
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
        if (result?.data) {
          let credentials;
          try { credentials = parseWifiQr(result.data); }
          catch (error) { onMessage(error.message); }
          if (credentials) { stop(); onResult(credentials); return; }
        }
      }
    } catch {
      stop();
      onMessage("Das Kamerabild konnte nicht gelesen werden. Starte die Kamera erneut oder gib den WLAN-Namen selbst ein.");
      return;
    }
    timer = schedule(() => frame(token));
  }
  async function start(deviceId) {
    stop();
    const token = generation;
    starting = true;
    onMessage("Kamera wird gestartet …");
    try {
      if (!mediaDevices?.getUserMedia || typeof decode !== "function") throw new Error("unavailable");
      const next = await mediaDevices.getUserMedia({ audio: false, video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
        width: { ideal: 1280 }, height: { ideal: 720 },
      } });
      if (token !== generation) { next.getTracks().forEach(track => track.stop()); return; }
      stream = next;
      video.srcObject = next;
      await video.play();
      if (token !== generation) return;
      const devices = (await mediaDevices.enumerateDevices()).filter(device => device.kind === "videoinput");
      if (token !== generation) return;
      const selected = next.getVideoTracks()[0]?.getSettings().deviceId;
      cameraSelect.replaceChildren();
      devices.forEach((device, index) => {
        const option = document.createElement("option");
        option.value = device.deviceId;
        option.textContent = device.label || `Kamera ${index + 1}`;
        cameraSelect.append(option);
      });
      cameraSelect.value = selected || deviceId || devices[0]?.deviceId || "";
      cameraSelect.disabled = devices.length < 2;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (token !== generation) return;
        stop(); onMessage("Die Kamera wurde getrennt. Schließe sie wieder an und starte sie erneut.");
      }, { once: true });
      starting = false;
      onMessage("Halte den WLAN-QR-Code ruhig vor die Kamera. Der ganze Code muss sichtbar sein.");
      frame(token);
    } catch (error) {
      if (token !== generation) return;
      stop();
      onMessage(error.name === "NotAllowedError" ? "Die Kamera ist nicht freigegeben. Du kannst das WLAN auch selbst eingeben." :
        error.name === "NotFoundError" ? "Keine Kamera gefunden. Schließe eine Kamera an oder gib das WLAN selbst ein." :
        "Die Kamera ist nicht verfügbar. Schließe andere Kamerafunktionen und versuche es erneut.");
    }
  }
  cameraSelect.onchange = () => { if (!starting) void start(cameraSelect.value); };
  return { start, stop };
}
