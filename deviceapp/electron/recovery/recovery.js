/* global window, document, ResizeObserver, Event, btoa */
import { initializeSms } from "./sms.mjs";
import { createQrScanner } from "./qrScanner.mjs";

export function initializeWifi({ shell = window.avatarmedikiShell, autoScan = true, extraInputs = [] } = {}) {
  const byId = id => document.getElementById(id);
  const status = byId("status");
  const inputs = [...["ssid", "identity", "passphrase", "domain", "anonymous-identity"].map(byId), ...extraInputs];
  let networks = [];
  let page = 0;
  let target = null;
  let busy = false;
  let scanning = false;
  let statusPending = false;
  let selectedButton = null;
  let step = "networks";
  let opening = false;
  let portalOpening = false;
  let enterpriseConfig = false;
  let portalSuggested = false;
  const screen = document.querySelector(".wifi-screen");
  const pageSize = 4;
  const errorMessage = error => String(error.message || error).replace(/^Error invoking remote method ['"][^'"]+['"]:\s*(?:Error:\s*)?/, "");
  function report(message, error = false) {
    const output = step === "success" ? byId("success-message") : status;
    output.textContent = message;
    output.classList.toggle("error", error);
  }
  async function holdRecovery(hold) { await shell?.kiosk?.holdRecovery?.(hold); }
  function showStep(next) {
    if (step === "phone" && next !== step) stopTransfer();
    step = next;
    screen.dataset.step = next;
    for (const [name, id] of Object.entries({ networks: "network-step", credentials: "wifi-form", qr: "qr-step", success: "success-step", sms: "sms-step", phone: "phone-step" })) { if (byId(id)) byId(id).hidden = name !== next; }
    byId("wifi-back").hidden = !["credentials", "qr", "sms", "phone"].includes(next);
  }
  initializeSms({ shell, open: async () => {
    selectedButton = byId("sms-open");
    await holdRecovery(true);
    hideKeyboard(); showStep("sms"); report("");
  } });
  function hideKeyboard() {
    byId("keyboard-panel").hidden = true;
    document.body.classList.remove("keyboard-open");
    for (const input of inputs) input.classList.remove("keyboard-target");
  }
  function keyboardHeight() {
    if (!byId("keyboard-panel").hidden) document.documentElement.style.setProperty("--keyboard-height", `${byId("keyboard-panel").getBoundingClientRect().height}px`);
  }
  // Bundled offline keyboard, with explicit symbol pages (including backslash,
  // braces, pipes and tilde) rather than the desktop layout's inaccessible AltGr.
  const keyboard = new window.SimpleKeyboard.default({
    layout: {
      default: ["1 2 3 4 5 6 7 8 9 0 {bksp}", "q w e r t z u i o p ü", "a s d f g h j k l ö ä", "{shift} y x c v b n m ß - {shift}", "{symbols} @ . {space} {enter}"],
      shift: ["! \" § $ % & / ( ) = {bksp}", "Q W E R T Z U I O P Ü", "A S D F G H J K L Ö Ä", "{shift} Y X C V B N M ? _ {shift}", "{symbols} @ . {space} {enter}"],
      symbols: ["1 2 3 4 5 6 7 8 9 0 {bksp}", "@ # € $ % & * + - =", "! \" ' : ; , . ? / \\", "{ } [ ] ( ) < > | ~ ^ ` _", "{letters} {space} {enter}"],
    },
    display: { "{bksp}": "⌫", "{enter}": "Fertig", "{shift}": "⇧", "{space}": "Leerzeichen", "{symbols}": "123 / #+=", "{letters}": "ABC" },
    useButtonTag: true,
    preventMouseDownDefault: true,
    onChange(value) {
      if (!target || target.disabled) return;
      // Assigning value moves the browser caret to the end. Restore the
      // keyboard's updated caret before input/select listeners read it back.
      const position = keyboard.getCaretPosition() ?? value.length;
      target.value = value;
      target.setSelectionRange(position, position);
      target.dispatchEvent(new Event("input", { bubbles: true }));
    },
    onKeyPress(key) {
      if (key === "{shift}") keyboard.setOptions({ layoutName: keyboard.options.layoutName === "shift" ? "default" : "shift" });
      if (key === "{symbols}" || key === "{letters}") keyboard.setOptions({ layoutName: key === "{symbols}" ? "symbols" : "default" });
      if (key === "{enter}") { hideKeyboard(); byId("connect").focus(); }
    },
  });
  async function showKeyboard(input) {
    if (shell?.keyboard) {
      // The native process is already stopped before a web preference is saved.
      const preference = await shell.keyboard.getPreference().catch(() => "system");
      if (preference !== "web") { hideKeyboard(); return; }
    }
    if (busy || input.disabled) return;
    target = input;
    keyboard.setInput(input.value);
    keyboard.setCaretPosition(input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
    for (const field of inputs) field.classList.toggle("keyboard-target", field === input);
    byId("keyboard-label").textContent = input.id === "passphrase" ? "WLAN-Passwort eingeben" : input.id === "ssid" ? "WLAN-Namen eingeben" : "Text eingeben";
    document.body.classList.add("keyboard-open");
    byId("keyboard-panel").hidden = false;
    byId("advanced").open = false;
    keyboardHeight();
    window.requestAnimationFrame(() => input.scrollIntoView({ block: "nearest" }));
  }
  new ResizeObserver(keyboardHeight).observe(byId("keyboard-panel"));
  for (const input of inputs) {
    input.addEventListener("focus", () => showKeyboard(input));
    input.addEventListener("click", () => showKeyboard(input));
    input.addEventListener("input", () => { if (target === input) keyboard.setInput(input.value); });
  }
  byId("hide-keyboard").onclick = hideKeyboard;
  byId("edit-keyboard").onclick = () => {
    const input = enterpriseConfig ? byId("domain") : !byId("password-label").hidden ? byId("passphrase") : byId("ssid");
    input.focus(); showKeyboard(input);
  };
  byId("show-password").onclick = () => {
    const visible = byId("passphrase").type === "password";
    byId("passphrase").type = visible ? "text" : "password";
    byId("show-password").textContent = visible ? "Verbergen" : "Anzeigen";
    byId("show-password").setAttribute("aria-pressed", String(visible));
  };
  function clearPassword() {
    byId("passphrase").value = "";
    byId("client-file").value = byId("ca-file").value = "";
    byId("passphrase").type = "password";
    byId("show-password").textContent = "Anzeigen";
    byId("show-password").setAttribute("aria-pressed", "false");
    keyboard.clearInput();
  }
  function updateSecurity() {
    hideKeyboard();
    const security = byId("security").value;
    const configuring = security === "enterprise" && enterpriseConfig;
    byId("enterprise-fields").hidden = !configuring;
    byId("wifi-form").querySelector(".credentials").hidden = configuring;
    byId("advanced").hidden = configuring;
    byId("domain").required = configuring;
    byId("connect").textContent = security === "enterprise" && !configuring ? "Weiter" : "Verbinden";
    byId("identity-label").hidden = security !== "enterprise";
    byId("identity").required = security === "enterprise";
    byId("password-label").hidden = ["none", "owe"].includes(security);
    byId("passphrase").required = !byId("password-label").hidden && security !== "enterprise";
    document.querySelector('label[for="passphrase"]').textContent = security === "enterprise" && byId("eap").value === "tls" ? "Zertifikat-Passwort (falls vergeben)" : "WLAN-Passwort";
  }
  byId("security").onchange = updateSecurity;
  byId("eap").onchange = () => {
    byId("phase2-label").hidden = byId("eap").value === "tls";
    byId("client-file-label").hidden = byId("eap").value !== "tls";
    updateSecurity();
    byId("phase2").replaceChildren(...(byId("eap").value === "peap" ? ["mschapv2", "gtc"] : ["pap", "mschapv2", "chap", "mschap"]).map(value => {
      const option = document.createElement("option"); option.value = value; option.textContent = value.toUpperCase(); return option;
    }));
  };
  byId("ca-mode").onchange = () => { byId("ca-file-label").hidden = byId("ca-mode").value !== "file"; };
  byId("advanced").addEventListener("toggle", () => { if (byId("advanced").open) hideKeyboard(); });
  function choose(network, button, credentials = null) {
    qrScanner.stop();
    void holdRecovery(true).catch(() => {});
    selectedButton = button;
    enterpriseConfig = false;
    portalSuggested = false;
    clearPassword();
    byId("identity").value = "";
    byId("domain").value = byId("anonymous-identity").value = byId("ca-file").value = byId("client-file").value = "";
    byId("eap").value = "peap"; byId("eap").onchange();
    byId("ca-mode").value = "system"; byId("ca-mode").onchange();
    byId("ssid").value = network?.ssid || "";
    byId("ssid-label").hidden = !!network && !credentials;
    byId("selected-network").textContent = network?.ssid || "WLAN-Namen eingeben";
    byId("security").value = network?.ssid?.toLowerCase() === "eduroam" ? "enterprise" : network?.security || "wpa";
    if (!byId("security").value) byId("security").value = "wpa";
    byId("hidden-network").checked = false;
    if (credentials) {
      byId("identity").value = credentials.identity;
      byId("passphrase").value = credentials.passphrase;
      byId("hidden-network").checked = credentials.hidden;
    }
    updateSecurity();
    showStep("credentials");
    byId("advanced").open = false;
    report(network?.active ? "Dieses WLAN ist verbunden. Du kannst Hallo Inge öffnen oder die Zugangsdaten ändern." : "Gib die Zugangsdaten ein und tippe auf Verbinden.");
    if (credentials) {
      report("WLAN-Code erkannt. Prüfe den WLAN-Namen und tippe auf Verbinden.");
      byId("connect").focus();
    }
    else if (!network) byId("ssid").focus();
    else if (!byId("identity-label").hidden) byId("identity").focus();
    else if (!byId("password-label").hidden) byId("passphrase").focus();
    else { report("Für dieses WLAN ist kein Passwort erforderlich."); byId("connect").focus(); }
  }
  byId("manual").onclick = event => choose(null, event.currentTarget);
  function backToNetworks() {
    if (busy || opening || portalOpening) return;
    qrScanner.stop();
    void holdRecovery(false).catch(() => {});
    hideKeyboard(); clearPassword();
    showStep("networks");
    report("Wähle dein WLAN aus.");
    selectedButton?.focus();
  }
  byId("wifi-back").onclick = () => {
    if (enterpriseConfig && step === "credentials" && !busy) { enterpriseConfig = false; hideKeyboard(); updateSecurity(); report("Gib deine Zugangsdaten ein."); }
    else backToNetworks();
  };
  byId("success-other").onclick = () => { backToNetworks(); if (!opening) void scan(); };
  const qrScanner = createQrScanner({
    video: byId("qr-video"), cameraSelect: byId("qr-camera"),
    onMessage: message => { byId("qr-message").textContent = message; },
    onResult: credentials => choose(credentials, byId("qr-scan"), credentials),
  });
  byId("qr-scan").onclick = async () => {
    selectedButton = byId("qr-scan");
    hideKeyboard(); clearPassword(); showStep("qr"); report("");
    byId("qr-title").focus();
    try { await holdRecovery(true); if (step === "qr") await qrScanner.start(); }
    catch { byId("qr-message").textContent = "Die Kamera konnte nicht gestartet werden. Bitte versuche es erneut."; }
  };
  const transfer = shell?.wifi?.transfer;
  let attempt = 0;
  function stopTransfer() {
    attempt++;
    if (transfer) void transfer("cancel").catch(() => {});
    byId("phone-qr")?.removeAttribute("src");
    if (byId("phone-name")) byId("phone-name").textContent = "";
  }
  async function beginTransfer() {
    if (busy) return;
    selectedButton = byId("phone-open");
    const id = ++attempt;
    const valid = () => id === attempt && step === "phone";
    const qr = byId("phone-qr");
    const label = byId("phone-name");
    const confirm = byId("phone-confirm");
    hideKeyboard(); clearPassword(); showStep("phone");
    qr.hidden = confirm.hidden = byId("phone-retry").hidden = true;
    byId("phone-help").hidden = false;
    label.textContent = "";
    byId("phone-title").focus();
    report("Bluetooth wird vorbereitet …");
    try {
      await holdRecovery(true);
      if (!valid()) return;
      if (!await transfer("start")) throw new Error();
      while (valid()) {
        const state = await transfer("status");
        if (!valid()) return;
        if (state.state === "closed") throw new Error();
        if (state.state === "waiting" && qr.hidden) {
          qr.src = state.image;
          qr.hidden = false;
          label.textContent = "Wähle „" + state.name + "“ auf deinem Handy.";
          report("Der Code gilt zwei Minuten. Zeige ihn nur der Person, die das WLAN einrichtet.");
        }
        if (state.state === "received" && confirm.hidden) {
          qr.hidden = byId("phone-help").hidden = true;
          qr.removeAttribute("src");
          label.textContent = "„" + state.ssid + "“";
          report("WLAN empfangen. Prüfe den Namen und tippe auf Verbinden.");
          confirm.hidden = false;
          confirm.focus();
        }
        await new Promise(resolve => window.setTimeout(resolve, 600));
      }
    } catch {
      if (!valid()) return;
      stopTransfer();
      qr.hidden = confirm.hidden = byId("phone-help").hidden = true;
      byId("phone-retry").hidden = false;
      report("Der Code ist abgelaufen oder Bluetooth ist nicht verfügbar. Versuche es erneut oder wähle dein WLAN direkt aus.", true);
    }
  }
  if (transfer && byId("phone-open")) {
    byId("phone-open").hidden = false;
    byId("phone-open").onclick = byId("phone-retry").onclick = beginTransfer;
    byId("phone-cancel").onclick = backToNetworks;
    byId("phone-confirm").onclick = async () => {
      if (busy || step !== "phone") return;
      attempt++;
      busy = true;
      const controls = [byId("phone-confirm"), byId("phone-cancel"), byId("wifi-back")];
      controls.forEach(button => { button.disabled = true; });
      report("Verbindung zum WLAN wird hergestellt …");
      try {
        await transfer("confirm");
        await connected();
      } catch {
        byId("phone-confirm").hidden = true;
        byId("phone-retry").hidden = false;
        report("Verbindung fehlgeschlagen. Prüfe dein Passwort und scanne einen neuen Code.", true);
      } finally {
        controls.forEach(button => { button.disabled = false; });
        busy = false;
        void refreshStatus();
      }
    };
    window.addEventListener("pagehide", stopTransfer);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && step === "phone" && !busy) backToNetworks();
    });
  }
  byId("qr-restart").onclick = () => qrScanner.start(byId("qr-camera").value);
  byId("qr-manual").onclick = () => choose(null, byId("qr-scan"));
  window.addEventListener("pagehide", () => qrScanner.stop());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      qrScanner.stop();
      if (step === "qr") byId("qr-message").textContent = "Kamera pausiert. Tippe auf „Kamera neu starten“, um weiter zu scannen.";
    }
  });
  const securityLabel = { wpa: "WPA / WPA2", wpa3: "WPA3", enterprise: "eduroam / Einrichtung", none: "Offen · ohne Passwort", owe: "Offen · verschlüsselt", wep: "WEP" };
  function renderNetworks() {
    const list = byId("networks");
    list.replaceChildren();
    networks.slice(page * pageSize, (page + 1) * pageSize).forEach(network => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `network${network.active ? " active" : ""}`;
      const name = document.createElement("span"); name.className = "network-name"; name.textContent = network.ssid;
      const detail = document.createElement("span"); detail.className = "network-detail";
      const strength = network.signal >= 65 ? "Starkes Signal" : network.signal >= 35 ? "Mittleres Signal" : "Schwaches Signal";
      detail.textContent = `${network.active ? "✓ Verbunden · " : ""}${securityLabel[network.security] || "Andere Sicherheit"} · ${strength}`;
      const arrow = document.createElement("span"); arrow.className = "network-arrow"; arrow.textContent = "›"; arrow.setAttribute("aria-hidden", "true");
      button.append(name, detail, arrow);
      button.onclick = () => choose(network, button);
      list.append(button);
    });
    const pages = Math.max(1, Math.ceil(networks.length / pageSize));
    byId("network-page").textContent = networks.length ? `${page + 1} von ${pages}` : "";
    byId("previous-networks").hidden = byId("next-networks").hidden = pages <= 1;
    byId("previous-networks").disabled = page === 0;
    byId("next-networks").disabled = page + 1 >= pages;
  }
  byId("previous-networks").onclick = () => { page--; renderNetworks(); };
  byId("next-networks").onclick = () => { page++; renderNetworks(); };
  function displayConnectivity(state) {
    byId("network-portal").hidden = !state.ssid && !state.wired || state.connectivity === "full" && !portalSuggested;
    if (step !== "success") return;
    const portal = state.connectivity === "portal";
    byId("portal-open").hidden = state.connectivity === "full" && !portalSuggested;
    byId("portal-open").textContent = portal ? "Im Netzwerk anmelden →" : "Netzwerkanmeldung öffnen";
    byId("success-title").textContent = portal ? "Im Netzwerk anmelden" : "WLAN verbunden";
    byId("success-description").textContent = portal ? "Dieses WLAN benötigt noch eine Anmeldung im Browser." : state.connectivity === "full" ? "Deine WLAN-Einrichtung ist abgeschlossen." : "Der Internetzugang ist noch nicht bestätigt. Manche WLANs benötigen eine Anmeldung.";
    byId("success-open").hidden = portal;
  }
  async function openPortal() {
    if (portalOpening || busy || opening) return;
    portalOpening = true; hideKeyboard(); qrScanner.stop();
    try {
      await holdRecovery(true);
      await shell.wifi.portal();
      showStep("success");
      const state = await shell.wifi.check();
      portalSuggested = state.connectivity !== "full";
      displayConnectivity(state); report("");
    } catch (error) { report(errorMessage(error), true); }
    finally { portalOpening = false; void refreshStatus(); }
  }
  byId("portal-open").onclick = openPortal;
  byId("network-portal").onclick = openPortal;
  async function refreshStatus() {
    if (!shell?.wifi?.status || statusPending || busy || scanning) return;
    statusPending = true;
    try {
      const state = await (shell.wifi.check?.() || shell.wifi.status());
      if (busy) return;
      displayConnectivity(state);
      const network = state.ssid ? (step === "success" ? "WLAN verbunden" : `WLAN: ${state.ssid}`) : state.wired ? "Über Netzwerkkabel verbunden" : state.wifiState === "connecting" ? "WLAN verbindet …" : "WLAN nicht verbunden";
      const internet = state.connectivity === "full" ? "Internetzugang vorhanden" : state.connectivity === "portal" ? "Anmeldung im Netzwerk erforderlich" : state.connectivity === "limited" ? "Kein Internetzugang" : "Internetzugang noch nicht bestätigt";
      byId("connection-status").textContent = `${network} · ${internet}`;
      byId("connection-status").parentElement.dataset.connected = String(!!state.ssid || state.wired);
    } catch { byId("connection-status").textContent = "Verbindungsstatus derzeit nicht verfügbar."; }
    finally { statusPending = false; }
  }
  async function scan() {
    if (busy || scanning) return;
    scanning = true;
    byId("scan").disabled = true;
    byId("scan").textContent = "Suche läuft …";
    if (step === "networks") report("WLAN-Netze werden gesucht …");
    try {
      if (!shell?.wifi) throw new Error("Die WLAN-Einrichtung ist auf diesem Gerät nicht verfügbar.");
      const result = await shell.wifi.scan();
      networks = result.networks;
      page = 0; renderNetworks();
      if (step === "networks") report(result.recovered ? "WLAN ist wieder eingeschaltet. Das Gerät bevorzugt jetzt WLAN. Bitte ein WLAN auswählen." : networks.length ? "Wähle dein WLAN aus." : "Kein WLAN gefunden. Prüfe den Router, suche erneut oder gib den WLAN-Namen selbst ein.");
    } catch (error) { if (step === "networks") report(errorMessage(error), true); }
    finally { scanning = false; byId("scan").disabled = false; byId("scan").textContent = "Erneut suchen"; void refreshStatus(); }
  }
  byId("scan").onclick = scan;
  async function openOmat() {
    if (opening || busy || portalOpening) return;
    opening = true;
    qrScanner.stop();
    byId("retry").disabled = byId("success-open").disabled = byId("success-other").disabled = true;
    byId("success-open").textContent = "Hallo Inge wird geöffnet …";
    report("Verbindung zu Hallo Inge wird geprüft …");
    try {
      if (await shell.kiosk.retry()) { clearPassword(); hideKeyboard(); }
      else { portalSuggested = true; byId("portal-open").hidden = byId("network-portal").hidden = false; report("Hallo Inge ist noch nicht erreichbar. Prüfe den Internetzugang oder öffne die Netzwerkanmeldung.", true); }
    } catch { report("Hallo Inge ist noch nicht erreichbar. Prüfe den Internetzugang und versuche es erneut.", true); }
    finally {
      opening = false;
      byId("retry").disabled = byId("success-open").disabled = byId("success-other").disabled = false;
      byId("success-open").textContent = "Hallo Inge öffnen →";
    }
  }
  byId("retry").onclick = openOmat;
  byId("success-open").onclick = openOmat;
  async function connected() {
    clearPassword();
    showStep("success");
    byId("connection-status").textContent = "WLAN verbunden.";
    byId("success-title").focus();
    report("Internetzugang wird geprüft …");
    try { displayConnectivity(await shell.wifi.check()); report(""); }
    catch { byId("portal-open").hidden = false; report("Internetzugang konnte noch nicht geprüft werden."); }
  }
  byId("wifi-form").onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (byId("security").value === "enterprise" && !enterpriseConfig) {
      enterpriseConfig = true; hideKeyboard(); updateSecurity();
      screen.scrollTop = 0; report("Prüfe die Anmeldeeinstellungen deiner Einrichtung."); return;
    }
    const input = { ssid: byId("ssid").value, security: byId("security").value, identity: byId("identity").value, passphrase: byId("passphrase").value, hidden: byId("hidden-network").checked };
    busy = true; hideKeyboard();
    const controls = [...byId("wifi-form").querySelectorAll("input, select, button"), byId("wifi-back"), byId("retry"), byId("scan")];
    controls.forEach(control => { control.disabled = true; });
    byId("connect").textContent = "Wird verbunden …";
    report(`Verbindung zu ${input.ssid} wird hergestellt …`);
    try {
    if (input.security === "enterprise") {
      Object.assign(input, { eap: byId("eap").value, phase2: byId("phase2").value, domain: byId("domain").value.trim(), anonymousIdentity: byId("anonymous-identity").value });
      if (input.eap === "tls") {
        const file = byId("client-file").files[0];
        if (!file || file.size > 96000) throw new Error("Bitte wähle dein persönliches Zertifikat (bis 96 KB).");
        input.clientCertificate = btoa(new Uint8Array(await file.arrayBuffer()).reduce((text, byte) => text + String.fromCharCode(byte), ""));
      }
      if (byId("ca-mode").value === "file") {
        const file = byId("ca-file").files[0];
        if (!file || file.size > 24000) throw new Error("Bitte wähle ein CA-Zertifikat (bis 24 KB).");
        input.caCertificate = btoa(new Uint8Array(await file.arrayBuffer()).reduce((text, byte) => text + String.fromCharCode(byte), ""));
      }
    }
      await holdRecovery(true);
      await shell.wifi.connect(input);
      await connected();
    } catch (error) { report(errorMessage(error), true); }
    finally {
      busy = false; controls.forEach(control => { control.disabled = false; });
      byId("connect").textContent = "Verbinden"; void refreshStatus();
    }
  };
  updateSecurity(); renderNetworks();
  window.setInterval(() => { if (autoScan || document.body.dataset.mode === "wifi") void refreshStatus(); }, 10_000);
  if (autoScan) void scan();
  return { scan, hideKeyboard, leave() {
    qrScanner.stop(); hideKeyboard();
    if (step === "qr") { showStep("networks"); report("Wähle dein WLAN aus."); }
  } };
}

if (!window.omatDebug) initializeWifi();
