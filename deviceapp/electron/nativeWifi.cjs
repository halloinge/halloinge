/* global __dirname */
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomUUID, X509Certificate } = require("node:crypto");

const execFileAsync = promisify(execFile);

function splitTerseLine(line) {
  const fields = [""];
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "\\" && index + 1 < line.length) {
      fields[fields.length - 1] += line[++index];
    } else if (line[index] === ":") {
      fields.push("");
    } else {
      fields[fields.length - 1] += line[index];
    }
  }
  return fields;
}

function normalizeSecurity(value) {
  const security = String(value || "").trim().toLowerCase();
  if (!security || security === "--" || security === "none") return "none";
  if (security === "owe") return "owe";
  if (security === "wpa3") return "wpa3";
  if (/802\.1x|eap|enterprise/.test(security)) return "enterprise";
  if (security.includes("wpa")) return "wpa";
  if (security.includes("wep")) return "wep";
  throw new Error("Diese WLAN-Verschlüsselung wird nicht unterstützt.");
}

function parseNetworks(stdout) {
  const networks = new Map();
  for (const line of stdout.split("\n")) {
    const [ssid, security, signal, active] = splitTerseLine(line);
    if (!ssid) continue;
    const network = {
      ssid,
      security: (() => { try { return normalizeSecurity(security); } catch { return security; } })(),
      signal: Math.max(0, Math.min(100, Number(signal) || 0)),
      active: active === "*",
    };
    const key = `${ssid}\0${network.security}`;
    const previous = networks.get(key);
    if (!previous || network.signal > previous.signal) {
      networks.set(key, { ...network, active: network.active || !!previous?.active });
    } else if (network.active) {
      previous.active = true;
    }
  }
  return [...networks.values()].sort((a, b) =>
    Number(b.active) - Number(a.active) || b.signal - a.signal || a.ssid.localeCompare(b.ssid),
  );
}

function validateInput(input) {
  if (!input || typeof input.ssid !== "string" || !input.ssid.trim() ||
      Buffer.byteLength(input.ssid, "utf8") > 32 || input.ssid.includes("\0")) {
    throw new Error("Bitte gib einen gültigen WLAN-Namen ein (höchstens 32 Bytes).");
  }
  for (const field of ["identity", "passphrase", "security", "anonymousIdentity", "domain", "eap", "phase2"]) {
    if (input[field] !== undefined && (typeof input[field] !== "string" ||
        input[field].includes("\0") || input[field].length > 256)) {
      throw new Error("Die WLAN-Zugangsdaten sind ungültig.");
    }
  }
  const security = normalizeSecurity(input.security || (input.passphrase ? "wpa" : "none"));
  if (security === "enterprise" && (!input.identity?.trim() || (input.eap !== "tls" && !input.passphrase))) {
    throw new Error("Bitte gib Benutzername und WLAN-Passwort ein.");
  }
  if (!["none", "owe"].includes(security) && !(security === "enterprise" && input.eap === "tls") && !input.passphrase) {
    throw new Error("Bitte gib das WLAN-Passwort ein.");
  }
  if (input.hidden !== undefined && typeof input.hidden !== "boolean") throw new Error("Ungültige Einstellung für ein verborgenes WLAN.");
  if (security === "wpa" && !/^[a-fA-F0-9]{64}$/.test(input.passphrase) &&
      (Buffer.byteLength(input.passphrase, "utf8") < 8 || Buffer.byteLength(input.passphrase, "utf8") > 63)) {
    throw new Error("Das WLAN-Passwort muss 8 bis 63 Bytes lang sein (oder ein Schlüssel mit 64 Hex-Zeichen).");
  }
  if (security === "enterprise") {
    if (!["peap", "ttls", "tls"].includes(input.eap) ||
        (input.eap !== "tls" && !(input.eap === "peap" ? ["mschapv2", "gtc"] : ["pap", "mschapv2", "chap", "mschap"]).includes(input.phase2))) {
      throw new Error("Bitte wähle das Anmeldeverfahren deiner Einrichtung.");
    }
    if (!input.domain || !input.domain.split(";").every(domain =>
      domain.length <= 253 && domain.includes(".") && domain.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) {
      throw new Error("Bitte gib die Server-Domain aus der WLAN-Anleitung deiner Einrichtung ein.");
    }
    if (input.eap === "tls" && (typeof input.clientCertificate !== "string" || !/^[a-zA-Z0-9+/]+={0,2}$/.test(input.clientCertificate) || input.clientCertificate.length > 131072)) {
      throw new Error("Bitte wähle dein persönliches Client-Zertifikat als PKCS#12-Datei (.p12 / .pfx).");
    }
    if (input.caCertificate) {
      try {
        if (typeof input.caCertificate !== "string" || input.caCertificate.length > 32768) throw new Error();
        const cert = new X509Certificate(Buffer.from(input.caCertificate, "base64"));
        if (!cert.ca) throw new Error();
        input = { ...input, caCertificate: cert.raw.toString("base64") };
      } catch { throw new Error("Bitte wähle ein gültiges CA-Zertifikat (PEM oder DER) deiner Einrichtung."); }
    }
  }
  return { ...input, security };
}

function createNativeWifiController(options = {}) {
  const run = options.run || ((args, timeout) => execFileAsync("nmcli", args, {
    encoding: "utf8", timeout, maxBuffer: 1024 * 1024,
    env: { ...process.env, LC_ALL: "C" },
  }));
  const installCertificate = options.installCertificate || ((uuid, credentials) => new Promise((resolve, reject) => {
    const child = execFile("python3", [require("node:path").join(__dirname, "balena", "wifi-certificate.py")],
      { timeout: 15000 }, error => error ? reject(new Error("Das CA-Zertifikat konnte nicht gespeichert werden.")) : resolve());
    child.stdin.end(JSON.stringify({ uuid, ...credentials }));
    child.stdin.on("error", () => {});
  }));
  const probe = options.probe || (() => new Promise(resolve => {
    const request = require("node:http").get("http://connectivitycheck.gstatic.com/generate_204", response => {
      response.destroy();
      resolve(response.statusCode === 204 ? "full" : response.statusCode >= 200 && response.statusCode < 400 ? "portal" : "limited");
    });
    request.setTimeout(6000, () => { request.destroy(); resolve("limited"); });
    request.on("error", () => resolve("limited"));
  }));
  const checkpoint = options.checkpoint || (async (action, path) => {
    try {
      const { stdout } = await execFileAsync("python3", [require("node:path").join(__dirname, "balena", "wifi-checkpoint.py"), action, ...(path ? [path] : [])], { timeout: 15_000 });
      return stdout.trim();
    } catch { throw new Error("Die sichere WLAN-Umschaltung ist nicht verfügbar. Bitte aktualisiere das Gerät."); }
  });
  const verifyRemote = options.verifyRemote || (async uuid => {
    const iface = (await nmcli(["-g", "GENERAL.DEVICES", "connection", "show", "uuid", uuid])).trim();
    if (!iface || iface.includes("\n")) throw new Error("WLAN-Verbindung konnte nicht geprüft werden.");
    const addresses = (await nmcli(["-g", "IP4.ADDRESS,IP6.ADDRESS", "device", "show", iface]))
      .split("\n").map(value => value.replace(/\\:/g, ":").split("/")[0].trim())
      .filter(value => require("node:net").isIP(value) && !value.startsWith("fe80:"));
    const url = new URL("/healthz", process.env.KIOSK_URL || "https://omat.wirewire.de");
    // Balena historically used an HTTP kiosk URL which redirects to HTTPS.
    url.protocol = "https:";
    const results = await Promise.all(addresses.map(localAddress => new Promise(resolve => {
      const request = require("node:https").get(url, { localAddress, family: require("node:net").isIP(localAddress) }, response => {
        response.resume(); resolve(response.statusCode === 200);
      });
      const timer = setTimeout(() => { request.destroy(); resolve(false); }, 10_000);
      request.on("close", () => clearTimeout(timer));
      request.on("error", () => resolve(false));
    })));
    if (!results.some(Boolean)) throw new Error("Das neue WLAN erreicht die Device-App nicht. Die vorherige Verbindung wird wiederhergestellt.");
  });
  const policy = options.policy || (async (action, mode) => {
    try {
      const { stdout } = await execFileAsync("python3", [require("node:path").join(__dirname, "balena", "network_policy.py"), action, ...(mode ? [mode] : [])], { timeout: 100_000 });
      return JSON.parse(stdout);
    } catch { throw new Error("Verbindungsmodus konnte nicht übernommen werden. Die bisherige Einstellung wird wiederhergestellt; bitte den Gerätestatus prüfen."); }
  });
  async function setMode(input) {
    if (!input || !["wifi-preferred", "wifi-only", "sim-only"].includes(input.mode) ||
        Object.keys(input).some(key => key !== "mode")) throw new Error("Ungültiger Verbindungsmodus.");
    if (connecting || pendingScan) throw new Error("Bitte warte, bis die laufende WLAN-Aktion abgeschlossen ist.");
    connecting = true;
    try { return await policy("set", input.mode); }
    finally { connecting = false; }
  }
  let connecting = false;
  let pendingScan = null;

  async function nmcli(args, timeout = 20_000) {
    try {
      const { stdout } = await run(args, timeout);
      return stdout;
    } catch (error) {
      // execFile errors include the complete command, including passwords.
      // Neither the renderer nor logs may receive the original error.
      const detail = String(error.stderr || "").toLowerCase();
      let message = "WLAN-Aktion fehlgeschlagen. Prüfe die Zugangsdaten und suche erneut nach deinem WLAN.";
      if (error.code === "ENOENT") message = "Die lokale WLAN-Steuerung ist nicht installiert.";
      else if (/secrets were required|no secrets|authentication|password|psk/.test(detail)) message = "Die Anmeldung am WLAN ist fehlgeschlagen. Prüfe das Passwort und versuche es erneut.";
      else if (/not found|no network with|could not be found/.test(detail)) message = "Das WLAN ist nicht erreichbar. Suche erneut oder richte es als verborgenes WLAN ein.";
      else if (/not authorized|permission denied/.test(detail)) message = "Die WLAN-Steuerung hat keine Berechtigung. Bitte starte das Gerät neu.";
      else if (error.killed || error.code === 3) message = "Die Verbindung dauert zu lange. Prüfe die Nähe zum Router und versuche es erneut.";
      throw new Error(message);
    }
  }

  async function prepareStation() {
    await nmcli(["radio", "wifi", "on"], 10_000);
    const active = await nmcli(["-t", "-f", "UUID,TYPE", "connection", "show", "--active"]);
    for (const line of active.trim().split("\n")) {
      const [uuid, type] = splitTerseLine(line);
      if (type !== "802-11-wireless") continue;
      const mode = await nmcli(["-g", "802-11-wireless.mode", "connection", "show", "uuid", uuid]);
      if (mode.trim() !== "ap") continue;
      // Legacy provisioning hotspots cannot scan as a station and must not
      // automatically take over the radio again after a failed connection.
      await nmcli(["connection", "modify", "uuid", uuid, "connection.autoconnect", "no"]);
      await nmcli(["connection", "down", "uuid", uuid]);
    }
  }

  async function status() {
    const [devices, connectivity, visible] = await Promise.all([
      nmcli(["-t", "-f", "DEVICE,TYPE,STATE", "device", "status"]),
      nmcli(["-t", "-f", "CONNECTIVITY", "general"]),
      nmcli(["-t", "-e", "yes", "-f", "SSID,SECURITY,SIGNAL,IN-USE", "device", "wifi", "list", "--rescan", "no"]),
    ]);
    const rows = devices.trim().split("\n").map(splitTerseLine);
    return {
      ssid: parseNetworks(visible).find(network => network.active)?.ssid || null,
      wifiState: rows.find(row => row[1] === "wifi")?.[2] || "unavailable",
      wired: rows.some(row => row[1] === "ethernet" && row[2] === "connected"),
      connectivity: connectivity.trim(),
    };
  }

  async function allowRecoveryWifi(recovery) {
    const current = await policy("status");
    if (current.mode !== "sim-only") return false;
    if (!recovery) throw new Error("Im Modus Nur SIM ist WLAN ausgeschaltet. Bitte zuerst den Verbindungsmodus ändern.");
    // Persist the override: otherwise the cellular worker disables Wi-Fi again.
    await policy("set", "wifi-preferred");
    return true;
  }

  async function scan(recovery = false) {
    if (connecting) throw new Error("Eine WLAN-Verbindung wird bereits aufgebaut.");
    if (!pendingScan) pendingScan = (async () => {
      const recovered = await allowRecoveryWifi(recovery);
      await prepareStation();
      const stdout = await nmcli([
        "-t", "-e", "yes", "-f", "SSID,SECURITY,SIGNAL,IN-USE",
        "device", "wifi", "list", "--rescan", "yes",
      ]);
      return { networks: parseNetworks(stdout), mock: false, controller: "network-manager", recovered };
    })().finally(() => { pendingScan = null; });
    return pendingScan;
  }

  async function connect(value, remote = false, recovery = false) {
    const input = validateInput(value);
    if (connecting) throw new Error("Eine WLAN-Verbindung wird bereits aufgebaut.");
    connecting = true;
    let recoveryCheckpoint;
    try {
      await pendingScan;
      if (recovery) await allowRecoveryWifi(true);
      if (remote && (await policy("status")).mode === "sim-only") throw new Error("Bitte zuerst den Modus Nur SIM verlassen.");
      if (remote) recoveryCheckpoint = await checkpoint("create");
      await prepareStation();
      if (remote || input.security === "enterprise" || input.hidden || ["wpa3", "owe"].includes(input.security)) {
        // A separate candidate preserves the working profile if authentication fails.
        const uuid = randomUUID();
        try {
          const args = [
            "connection", "add", "type", "wifi", "ifname", "*",
            "con-name", `omat-${uuid}`, "connection.uuid", uuid, "connection.autoconnect", "no", "ssid", input.ssid,
          ];
          if (input.hidden) args.push("802-11-wireless.hidden", "yes");
          if (input.security === "enterprise") {
            // TLS client credentials are installed by D-Bus before activation.
            // Initially create a valid PEAP candidate; the helper replaces EAP.
            args.push("wifi-sec.key-mgmt", "wpa-eap", "802-1x.eap", input.eap === "tls" ? "peap" : input.eap,
              "802-1x.phase2-auth", input.eap === "tls" ? "mschapv2" : input.phase2, "802-1x.identity", input.identity,
              "802-1x.anonymous-identity", input.anonymousIdentity || "",
              "802-1x.domain-suffix-match", input.domain,
              "802-1x.system-ca-certs", input.caCertificate ? "no" : "yes");
            if (input.eap !== "tls") args.push("802-1x.password", input.passphrase);
          }
          else if (["wpa", "wpa3"].includes(input.security)) args.push("wifi-sec.key-mgmt", input.security === "wpa3" ? "sae" : "wpa-psk", "wifi-sec.psk", input.passphrase);
          else if (input.security === "owe") args.push("wifi-sec.key-mgmt", "owe");
          else if (input.security === "wep") args.push("wifi-sec.key-mgmt", "none", "wifi-sec.wep-key0", input.passphrase);
          if (remote) args.push("ipv4.route-metric", "600", "ipv6.route-metric", "600", "connection.autoconnect-priority", "100");
          await nmcli(args);
          if (input.security === "enterprise" && (input.caCertificate || input.eap === "tls")) await installCertificate(uuid, {
            certificate: input.caCertificate, clientCertificate: input.eap === "tls" ? input.clientCertificate : undefined,
            privateKeyPassword: input.eap === "tls" ? input.passphrase || "" : undefined,
          });
          await nmcli(["--wait", "30", "connection", "up", "uuid", uuid], 35_000);
          if (remote) await verifyRemote(uuid);
          if (remote) {
            await checkpoint("commit", recoveryCheckpoint);
            recoveryCheckpoint = null;
          }
          // A process exit before commit must leave the candidate non-autoconnecting.
          await nmcli(["connection", "modify", "uuid", uuid, "connection.autoconnect", "yes"]);
        } catch (error) {
          await nmcli(["connection", "delete", "uuid", uuid]).catch(() => undefined);
          throw error;
        }
      } else {
        const args = ["--wait", "30", "device", "wifi", "connect", input.ssid];
        if (input.security !== "none") args.push("password", input.passphrase);
        await nmcli(args, 35_000);
      }
      return { mock: false, controller: "network-manager" };
    } finally {
      if (recoveryCheckpoint) await checkpoint("rollback", recoveryCheckpoint).catch(() => undefined);
      connecting = false;
    }
  }

  async function check() {
    await nmcli(["networking", "connectivity", "check"], 15000).catch(() => undefined);
    const state = await status();
    if ((state.ssid || state.wired) && state.connectivity !== "full") state.connectivity = await probe();
    return state;
  }
  return { setMode, mode: () => policy("status"), scan, connect, recoveryConnect: value => connect(value, false, true), remoteConnect: value => connect(value, true), status, check };
}

module.exports = { createNativeWifiController, parseNetworks, validateInput };
