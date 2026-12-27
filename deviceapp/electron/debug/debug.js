/* global window, document, navigator, ResizeObserver, MediaRecorder, Blob, requestAnimationFrame, cancelAnimationFrame */
import { initializeWifi } from "../recovery/recovery.js";
import { microphoneLevel } from "./audioLevel.mjs";

const api = window.omatDebug;
const byId = id => document.getElementById(id);
let mode = "collapsed";
let info;
let audioState;
let pendingConfirmation;
let confirmationReturn = "toolbar";
let refreshPending = false;
const report = text => { byId("notice").textContent = text; };
const errorMessage = error => String(error.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
function guarded(button, action) {
  button.onclick = async () => {
    button.disabled = true;
    try { await action(); } catch (error) { report(errorMessage(error)); }
    finally { button.disabled = false; }
  };
}
function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  Object.assign(node, attributes);
  return node;
}
function definitionList(target, values) {
  target.replaceChildren();
  for (const [key, value] of Object.entries(values)) {
    target.append(element("dt", key), element("dd", value ?? "Nicht verfügbar"));
  }
}

async function show(next) {
  if (mode === "dashboard" && next !== "dashboard") stopMedia();
  wifiUI.leave();
  await api.mode(next);
  mode = next;
  document.body.dataset.mode = next;
  if (next !== "confirm") report("");
  if (next === "collapsed") {
    byId("menu").focus();
    return;
  }
  document.querySelector(`[data-panel="${next}"] h1`)?.focus();
  if (next === "toolbar") byId("shutdown").focus();
  if (next === "wifi") void wifiUI.scan();
  if (next === "dashboard") void refreshMediaDevices().catch(error => report(errorMessage(error)));
  if (next !== "confirm") void refresh();
}
for (const button of document.querySelectorAll("[data-page]")) guarded(button, () => show(button.dataset.page));
const wifiUI = initializeWifi({
  shell: { keyboard: api.keyboard, wifi: api.wifi, kiosk: { retry: async () => {
    const opened = await api.open();
    if (opened) await show("collapsed");
    return opened;
  } } },
  autoScan: false, extraInputs: [byId("kiosk-url")],
});
new ResizeObserver(() => {
  if (mode === "toolbar") void api.height(byId("toolbar").getBoundingClientRect().height).catch(() => {});
}).observe(byId("toolbar"));

function setController(state) {
  if (info) info.controller = state;
  byId("controller-status").textContent = !state.enabled ? "Fernbedienung ist deaktiviert." : state.active ? "Fernbedienung ist aktiv." : state.devicePresent ? "Fernbedienung erkannt; Eingabeverbindung noch nicht bereit." : "Keine Fernbedienung erkannt.";
  byId("toggle-controller").textContent = state.enabled ? "Fernbedienung deaktivieren" : "Fernbedienung aktivieren";
}
function displayPower(state) {
  const select = byId("power-mode");
  select.disabled = !state?.available;
  select.value = state?.mode || "suspend";
  select.querySelector('[value="screen-off"]').disabled = !state?.screenOffAvailable;
  byId("power-mode-description").textContent = !state?.available
    ? "Die Steuerung des Ein/Aus-Tasters ist gerade nicht verfügbar."
    : state.mode === "screen-off"
      ? "App, Ton und WLAN laufen weiter. Mit Ein/Aus wird der Bildschirm wieder hell. Benötigt mehr Akku als Standby."
      : "Das Gerät schläft. App und WLAN pausieren. Mit Ein/Aus wieder aufwecken.";
}
byId("power-mode").onchange = async event => {
  const select = event.target;
  select.disabled = true;
  try {
    const state = await api.powerMode(select.value);
    if (info) info.power = state;
    displayPower(state);
    report("Einstellung für den Ein/Aus-Taster gespeichert.");
  } catch (error) {
    displayPower(info?.power);
    report(errorMessage(error));
  }
};
function displayInfo(value) {
  displayPower(value.power);
  info = value;
  const { battery, network } = value.diagnostics;
  const batteryText = battery.available ? `Akku ${battery.percent} %${battery.charging ? " · lädt" : ""}` : "Akku: nicht verfügbar";
  const networkText = network.wifiSsid ? `WLAN: ${network.wifiSsid}` : network.online ? "Netzwerk verbunden" : "Netzwerk offline";
  byId("device-status").textContent = `${batteryText} · ${networkText}`;
  byId("wifi-button").textContent = network.wifiSsid ? `WLAN: ${network.wifiSsid}` : "WLAN einrichten";
  byId("shutdown").disabled = byId("reboot").disabled = !value.supervisor.power;
  byId("restart").disabled = !value.supervisor.restart;
  for (const id of ["shutdown", "reboot", "restart"]) byId(id).title = byId(id).disabled ? "Balena-Supervisor ist hier nicht verfügbar." : "";
  byId("brightness").disabled = !value.brightness.available;
  if (value.brightness.available) {
    byId("brightness").value = value.brightness.percent;
    byId("brightness-value").textContent = `${value.brightness.percent} %`;
  } else byId("brightness-value").textContent = "Nicht verfügbar";
  byId("brightness").title = value.brightness.message || "";
  byId("reload-camera-driver").disabled = !value.camera.reloadAvailable;
  byId("reload-camera-driver").title = value.camera.reloadAvailable ? "USB-Kameras dürfen nicht von anderen Anwendungen verwendet werden." : "Kein unterstützter USB-Kameratreiber erkannt.";
  if (!byId("kiosk-url").value) byId("kiosk-url").value = value.kioskUrl;
  byId("version").textContent = `Hallo Inge ${value.version} · Electron ${value.electron} · ${value.architecture} · balenaOS ${value.hostOS || "unbekannt"}${value.release ? ` · Release ${value.release}` : ""}`;
  definitionList(byId("system-info"), { Website: value.kioskUrl, Gerät: value.deviceType, Betriebssystem: value.hostOS, Architektur: value.architecture, Akku: batteryText, Netzwerk: networkText, "WLAN-Signal": network.wifiSignalPercent === null ? null : `${network.wifiSignalPercent} %`, Kameratreiber: value.camera.drivers.join(", ") || "Nicht erkannt" });
  definitionList(byId("gpu-info"), value.gpu);
  setController(value.controller);
}
async function refresh() {
  if (refreshPending || mode === "collapsed" || mode === "confirm") return;
  refreshPending = true;
  try {
    const results = await Promise.allSettled([api.info(), api.audio.get()]);
    if (results[0].status === "fulfilled") displayInfo(results[0].value);
    else report(errorMessage(results[0].reason));
    if (results[1].status === "fulfilled") displayAudio(results[1].value);
    else {
      byId("volume").disabled = true;
      byId("volume-value").textContent = "Nicht verfügbar";
      byId("outputs").textContent = "Audio ist noch nicht bereit. Prüfe die angeschlossenen Geräte und suche erneut.";
    }
  } finally { refreshPending = false; }
}
window.setInterval(() => { if (!document.querySelector("input:focus, select:focus")) void refresh(); }, 20_000);

function rangeControl(label, value, min, max, onChange) {
  const field = element("label", label);
  const output = element("output", String(value));
  const slider = element("input", undefined, { type: "range", min: String(min), max: String(max), value: String(value) });
  slider.setAttribute("aria-label", label);
  slider.oninput = () => { output.textContent = slider.value; };
  slider.onchange = async () => {
    slider.disabled = true;
    try { await onChange(Number(slider.value)); }
    catch (error) { report(errorMessage(error)); }
    finally { slider.disabled = false; }
  };
  field.append(output, slider);
  return field;
}
function displayAudio(state) {
  audioState = state;
  const sink = state.sinks.find(s => s.id === state.defaultSink);
  byId("volume").disabled = !sink;
  byId("volume").value = sink?.muted ? 0 : sink?.percent || 0;
  byId("volume-value").textContent = sink ? `${sink.muted ? 0 : sink.percent} %` : "Nicht verfügbar";
  if (mode !== "dashboard") return;
  byId("outputs").replaceChildren();
  if (!state.sinks.length) byId("outputs").textContent = "Keine Audioausgabe erkannt.";
  for (const device of state.sinks) {
    const card = element("div", undefined, { className: "device" });
    card.append(element("h3", `${device.label}${device.id === state.defaultSink ? " (Standard)" : ""}`));
    if (device.ports.length) {
      const label = element("label", "Anschluss (Lautsprecher / Kopfhörer)");
      const select = element("select");
      for (const port of device.ports) select.append(element("option", `${port.label}${port.available ? "" : " – nicht angeschlossen"}`, { value: port.id, disabled: !port.available }));
      select.value = device.port;
      select.onchange = async () => {
        try { displayAudio(await api.audio.port({ id: device.id, port: select.value })); }
        catch (error) { report(errorMessage(error)); }
      };
      label.append(select); card.append(label);
    }
    card.append(rangeControl("Ausgangslautstärke (%)", device.muted ? 0 : device.percent || 0, 0, 100, async percent => displayAudio(await api.audio.volume({ kind: "sink", id: device.id, percent }))));
    const actions = element("div", undefined, { className: "actions" });
    const tests = [...device.channels.map((channel, i) => [channel === "front-left" ? "Links" : channel === "front-right" ? "Rechts" : channel, i]), ["Stereo", "stereo"], ["Alle Kanäle nacheinander", "all"]];
    for (const [label, channel] of tests) {
      const button = element("button", label);
      guarded(button, async () => { report(`Testton: ${device.label} · ${label}`); await api.audio.play({ id: device.id, channel }); report("Tontest beendet."); });
      actions.append(button);
    }
    card.append(actions); byId("outputs").append(card);
  }
  byId("inputs").replaceChildren();
  for (const source of state.sources) byId("inputs").append(rangeControl(`Mikrofonpegel: ${source.label} (%)`, source.muted ? 0 : source.percent || 0, 0, 100, async percent => displayAudio(await api.audio.volume({ kind: "source", id: source.id, percent }))));
  byId("boosts").replaceChildren();
  if (!state.boosts.length) byId("boosts").textContent = "Dieses Gerät meldet keinen regelbaren Mikrofon-Boost.";
  for (const boost of state.boosts) byId("boosts").append(rangeControl(`Mikrofon-Boost: ${boost.label}`, boost.value, boost.min, boost.max, async value => displayAudio(await api.audio.boost({ card: boost.card, id: boost.id, value }))));
}
for (const id of ["volume", "brightness"]) {
  byId(id).oninput = () => { byId(`${id}-value`).textContent = `${byId(id).value} %`; };
  byId(id).onchange = async () => {
    try {
      const percent = Number(byId(id).value);
      if (id === "brightness") {
        const result = await api.brightness(percent);
        byId("brightness-value").textContent = `${result.percent} %`;
      } else displayAudio(await api.audio.volume({ kind: "sink", id: audioState.defaultSink, percent }));
    } catch (error) { report(errorMessage(error)); }
  };
}
guarded(byId("refresh-audio"), async () => { displayAudio(await api.audio.get()); await refreshMediaDevices(); });
guarded(byId("stop-audio"), async () => { await api.audio.stop(); byId("recording").pause(); report("Testwiedergabe gestoppt."); });
guarded(byId("refresh-controller"), async () => setController(await api.controllerRefresh()));
guarded(byId("toggle-controller"), async () => setController(await api.controllerEnabled(!info.controller.enabled)));
guarded(byId("open-url"), async () => { await api.open(byId("kiosk-url").value); await show("collapsed"); });

async function confirmAction(title, text, label, action, cache = false) {
  confirmationReturn = mode;
  pendingConfirmation = action;
  byId("confirm-title").textContent = title;
  byId("confirm-text").textContent = text;
  byId("confirm-action").textContent = label;
  byId("clear-data-label").hidden = !cache;
  byId("clear-data").checked = false;
  await show("confirm");
  byId("cancel").focus();
}
for (const [id, action, title, text, label] of [
  ["shutdown", "shutdown", "Gerät ausschalten?", "Das Gerät wird vollständig ausgeschaltet. Du musst es anschließend am Gerät wieder einschalten.", "Jetzt ausschalten"],
  ["reboot", "reboot", "Gerät neu starten?", "Laufende Gespräche und Wiedergaben werden beendet. Hallo Inge startet danach automatisch.", "Jetzt neu starten"],
  ["restart", "restart", "Kiosk neu laden?", "Balena startet die Anwendung neu. Laufende Gespräche und Wiedergaben werden beendet.", "Kiosk neu laden"],
]) guarded(byId(id), () => confirmAction(title, text, label, async () => {
  await api.supervisor(action); report("Balena hat die Aktion angenommen.");
}));
guarded(byId("cache"), () => confirmAction("Hallo Inge-Cache löschen?", "Die Website wird anschließend neu geladen. Optional kannst du auch ihre Anmeldungen und lokalen Daten löschen. WLAN-Einstellungen und die separate WhatsApp-Anmeldung bleiben erhalten.", "Cache löschen und neu laden", () => api.cache(byId("clear-data").checked), true));
guarded(byId("cancel"), async () => { pendingConfirmation = null; await show(confirmationReturn); });
guarded(byId("confirm-action"), async () => {
  const action = pendingConfirmation;
  if (!action) return;
  byId("cancel").disabled = true;
  try {
    await action(); pendingConfirmation = null;
    await show(confirmationReturn);
    report("Aktion ausgeführt.");
  } catch (error) {
    byId("confirm-text").textContent = errorMessage(error);
  } finally { byId("cancel").disabled = false; }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    if (mode === "confirm") { if (!byId("cancel").disabled) byId("cancel").click(); }
    else void show(mode === "toolbar" ? "collapsed" : "toolbar");
  }
  if (event.key === "Tab" && mode === "confirm") {
    const elements = [...document.querySelectorAll('[data-panel="confirm"] button, [data-panel="confirm"] input')].filter(node => !node.disabled && node.getClientRects().length);
    const first = elements[0], last = elements.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});

let cameraStream;
let micStream;
let micContext;
let micFrame;
let recorder;
let recordTimer;
let mediaGeneration = 0;
let cameraGeneration = 0;
let recordingUrl;
let photoUrl;
function stopCamera() {
  cameraGeneration++;
  cameraStream?.getTracks().forEach(track => track.stop()); cameraStream = null;
  byId("camera-preview").srcObject = null;
  byId("camera-status").textContent = "Kamera ist ausgeschaltet.";
}
function stopMic() {
  mediaGeneration++;
  window.clearTimeout(recordTimer);
  if (recorder?.state === "recording") recorder.stop();
  recorder = null;
  micStream?.getTracks().forEach(track => track.stop()); micStream = null;
  if (micContext) void micContext.close(); micContext = null;
  cancelAnimationFrame(micFrame); byId("mic-level").value = 0;
  byId("mic-level-value").textContent = "Mikrofon ist ausgeschaltet.";
  byId("mic-status").textContent = "Mikrofon ist ausgeschaltet.";
}
function stopMedia() {
  stopCamera(); stopMic(); byId("recording").pause();
  void api.audio.stop().catch(() => {});
}
async function refreshMediaDevices() {
  if (!navigator.mediaDevices) throw new Error("Kamera und Mikrofon sind hier nicht verfügbar.");
  const devices = await navigator.mediaDevices.enumerateDevices();
  for (const [id, kind, label] of [["camera-device", "videoinput", "Standardkamera"], ["microphone-device", "audioinput", "Standardmikrofon"]]) {
    const select = byId(id), previous = select.value;
    select.replaceChildren(element("option", label, { value: "" }));
    devices.filter(d => d.kind === kind).forEach((device, index) => select.append(element("option", device.label || `${label} ${index + 1}`, { value: device.deviceId })));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }
}
async function startCamera() {
  stopCamera(); const current = cameraGeneration;
  const deviceId = byId("camera-device").value;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 },
    },
    audio: false,
  });
  if (current !== cameraGeneration || mode !== "dashboard") { stream.getTracks().forEach(track => track.stop()); return; }
  cameraStream = stream; byId("camera-preview").srcObject = stream;
  await byId("camera-preview").play();
  const settings = stream.getVideoTracks()[0].getSettings();
  byId("camera-status").textContent = `Kamera aktiv · ${settings.width} × ${settings.height}`;
  await refreshMediaDevices();
}
guarded(byId("start-camera"), startCamera);
guarded(byId("restart-camera"), startCamera);
guarded(byId("stop-camera"), stopCamera);
guarded(byId("reload-camera-driver"), () => confirmAction("USB-Kameratreiber neu laden?", "Die USB-Kameras werden kurz getrennt. Beende vorher laufende Videoanrufe.", "Treiber neu laden", async () => { stopCamera(); await api.cameraReload(); await refreshMediaDevices(); }));
byId("camera-device").onchange = () => { if (cameraStream) void startCamera().catch(error => report(errorMessage(error))); };
guarded(byId("snapshot"), async () => {
  const video = byId("camera-preview");
  if (!cameraStream || !video.videoWidth) throw new Error("Starte zuerst die Kamera.");
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Foto konnte nicht aufgenommen werden.");
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = URL.createObjectURL(blob); byId("photo-image").src = photoUrl;
  byId("save-photo").href = photoUrl;
  byId("photo-meta").textContent = `${canvas.width} × ${canvas.height} · ${new Date().toLocaleString("de-DE")}`;
  byId("photo").hidden = false;
});
guarded(byId("delete-photo"), () => { if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = null; byId("photo-image").removeAttribute("src"); byId("photo").hidden = true; });
async function startMic() {
  stopMic(); const current = mediaGeneration;
  const deviceId = byId("microphone-device").value;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true, video: false });
  if (current !== mediaGeneration || mode !== "dashboard") { stream.getTracks().forEach(track => track.stop()); return false; }
  micStream = stream;
  const context = new window.AudioContext(); micContext = context;
  await context.resume();
  if (current !== mediaGeneration || mode !== "dashboard") return false;
  const analyser = context.createAnalyser(); analyser.fftSize = 2048;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const draw = () => {
    analyser.getFloatTimeDomainData(samples);
    const level = microphoneLevel(samples);
    byId("mic-level").value = level.value;
    byId("mic-level-value").textContent = level.text;
    micFrame = requestAnimationFrame(draw);
  };
  draw(); byId("mic-status").textContent = "Mikrofon aktiv. Sprich, um den Pegel zu prüfen.";
  await refreshMediaDevices(); return current === mediaGeneration && mode === "dashboard";
}
guarded(byId("listen-mic"), startMic);
guarded(byId("stop-mic"), stopMic);
byId("microphone-device").onchange = stopMic;
guarded(byId("record-mic"), async () => {
  byId("recording").pause();
  if (!await startMic()) return;
  const current = mediaGeneration;
  const chunks = [];
  const activeRecorder = new MediaRecorder(micStream);
  recorder = activeRecorder;
  activeRecorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  activeRecorder.onstop = async () => {
    if (current !== mediaGeneration || mode !== "dashboard") return;
    stopMic();
    if (recordingUrl) URL.revokeObjectURL(recordingUrl);
    recordingUrl = URL.createObjectURL(new Blob(chunks, { type: activeRecorder.mimeType }));
    const playback = byId("recording"); playback.src = recordingUrl; playback.hidden = false;
    byId("mic-status").textContent = "Aufnahme fertig. Wiedergabe über den Standardausgang.";
    try { await playback.play(); } catch { report("Aufnahme bereit. Drücke Wiedergabe zum Anhören."); }
  };
  activeRecorder.start(); byId("mic-status").textContent = "Aufnahme läuft – sprich für 3 Sekunden.";
  recordTimer = window.setTimeout(() => { if (activeRecorder.state === "recording") activeRecorder.stop(); }, 3_000);
});
navigator.mediaDevices?.addEventListener("devicechange", () => { if (mode === "dashboard") void refreshMediaDevices().catch(() => {}); });
window.addEventListener("pagehide", () => { stopMedia(); if (photoUrl) URL.revokeObjectURL(photoUrl); if (recordingUrl) URL.revokeObjectURL(recordingUrl); });
