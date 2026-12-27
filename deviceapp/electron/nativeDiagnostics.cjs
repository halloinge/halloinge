/* global __dirname */
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const DEFAULT_POWER_SUPPLY_DIRECTORY = "/sys/class/power_supply";

function unavailableBattery() {
  return { available: false, percent: null, charging: null };
}

function offlineNetwork() {
  return {
    online: false,
    type: "offline",
    wifiSsid: null,
    wifiSignalPercent: null,
    estimatedDownlinkMbps: null,
    estimatedUplinkMbps: null,
    effectiveType: null,
    rttMs: null,
    simInUse: false,
  };
}

function cleanText(value, maximumLength = 160) {
  return String(value || "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximumLength);
}

function percent(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 100
    ? Math.round(number)
    : null;
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function parseJson(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function splitTerseLine(line) {
  const values = [];
  let value = "";
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const next = line[index + 1];
    if (character === "\\" && next) {
      value += next;
      index += 1;
    } else if (character === ":") {
      values.push(value);
      value = "";
    } else {
      value += character;
    }
  }
  values.push(value);
  return values;
}

function connectionType(value) {
  const normalized = cleanText(value).toLowerCase();
  if (/wifi|wireless|802\.11|native\s*802\.11/.test(normalized)) return "wifi";
  if (/gsm|cdma|cellular|wireless\s*wan|wwan|3gpp|mobile/.test(normalized)) {
    return "cellular";
  }
  if (/vpn|wireguard|tun|tap|utun/.test(normalized)) return "vpn";
  if (/ethernet|802\.3|en\d+/.test(normalized)) return "ethernet";
  return "unknown";
}

function speedMbps(value) {
  const text = cleanText(value).replace(",", ".");
  const match = /([\d.]+)\s*(gbps|gbit\/s|mbps|mbit\/s|kbps|kbit\/s)/i.exec(text);
  if (!match) return positiveNumber(text);
  const number = positiveNumber(match[1]);
  if (number === null) return null;
  const unit = match[2].toLowerCase();
  if (unit.startsWith("g")) return number * 1000;
  if (unit.startsWith("k")) return number / 1000;
  return number;
}

function simUsage(type) {
  if (type === "cellular") return true;
  if (type === "wifi" || type === "ethernet" || type === "offline") {
    return false;
  }
  return null;
}

function networkResult(input) {
  const online = input.online === true;
  const type = online ? input.type || "unknown" : "offline";
  return {
    online,
    type,
    wifiSsid: type === "wifi" ? cleanText(input.wifiSsid) || null : null,
    wifiSignalPercent:
      type === "wifi" ? percent(input.wifiSignalPercent) : null,
    estimatedDownlinkMbps: positiveNumber(input.estimatedDownlinkMbps),
    estimatedUplinkMbps: positiveNumber(input.estimatedUplinkMbps),
    effectiveType: null,
    rttMs: null,
    simInUse: simUsage(type),
  };
}

function fallbackNetwork(networkInterfaces) {
  const entries = Object.entries(networkInterfaces() || {}).filter(
    ([, addresses]) =>
      Array.isArray(addresses) && addresses.some((address) => !address.internal),
  );
  if (!entries.length) return offlineNetwork();
  const [name] = entries[0];
  return networkResult({ online: true, type: connectionType(name) });
}

function createNativeDiagnosticsController(options = {}) {
  const platform = options.platform || process.platform;
  const powerSupplyDirectory =
    options.powerSupplyDirectory || DEFAULT_POWER_SUPPLY_DIRECTORY;
  const readFile = options.readFile || fs.readFile.bind(fs);
  const readdir = options.readdir || fs.readdir.bind(fs);
  const networkInterfaces = options.networkInterfaces || os.networkInterfaces;
  const windowsWifi = options.windowsWifi || (async () => null);
  const run =
    options.run ||
    ((file, args, timeout = 10_000) =>
      execFileAsync(file, args, {
        encoding: "utf8",
        maxBuffer: 1024 * 1024,
        timeout,
        windowsHide: true,
        env: { ...process.env, LC_ALL: "C" },
      }));

  const now = options.now || Date.now;
  const probeCellular = options.probeCellular || (async device => {
    const result = await run("python3", [path.join(__dirname, "balena", "cellular-check.py"), device,
      process.env.KIOSK_URL || "https://omat.wirewire.de"], 15_000);
    const value = JSON.parse(result.stdout).internet;
    return typeof value === "boolean" ? value : null;
  });
  let cellularCache = null;
  let cellularPending = null;
  async function cellularStatus(connections) {
    const modems = connections.filter(item => connectionType(item.rawType) === "cellular");
    if (!modems.length) {
      cellularCache = null;
      return { connected: false, internet: null, checkedAt: null };
    }
    const key = JSON.stringify(modems);
    if (cellularCache?.key === key && now() - cellularCache.at < 300_000) return cellularCache.value;
    if (cellularPending?.key === key) return cellularPending.promise;
    const promise = (async () => {
      const results = await Promise.all(modems.map(item => probeCellular(item.device).catch(() => null)));
      const internet = results.includes(true) ? true : results.every(value => value === false) ? false : null;
      const at = now();
      const value = { connected: true, internet, checkedAt: new Date(at).toISOString() };
      cellularCache = { key, at, value };
      return value;
    })();
    cellularPending = { key, promise };
    try { return await promise; }
    finally { if (cellularPending?.promise === promise) cellularPending = null; }
  }

  async function linuxBattery() {
    const entries = await readdir(powerSupplyDirectory);
    for (const entry of entries.sort()) {
      const directory = path.join(powerSupplyDirectory, entry);
      try {
        const type = cleanText(await readFile(path.join(directory, "type"), "utf8"));
        if (type.toLowerCase() !== "battery") continue;
        const readOptional = (name) => readFile(path.join(directory, name), "utf8").catch(() => "");
        const scope = (await readOptional("scope")).trim().toLowerCase();
        if (scope === "device" || (await readOptional("present")).trim() === "0") continue;
        let batteryPercent = percent(await readOptional("capacity"));
        if (batteryPercent === null) {
          for (const unit of ["energy", "charge"]) {
            const now = await readOptional(`${unit}_now`);
            const full = positiveNumber(await readOptional(`${unit}_full`));
            if (now.trim() && full !== null) batteryPercent = percent(Number(now) / full * 100);
            if (batteryPercent !== null) break;
          }
        }
        if (batteryPercent === null) continue;
        const status = cleanText(await readOptional("status")).toLowerCase();
        return {
          available: true,
          percent: batteryPercent,
          charging: ["charging", "full"].includes(status) ? true
            : ["discharging", "not charging"].includes(status) ? false : null,
        };
      } catch {
        // Some power supplies expose incomplete data. Try the next entry.
      }
    }
    return unavailableBattery();
  }

  async function linuxNetwork() {
    const activeOutput = await run("nmcli", [
      "-t",
      "-e",
      "yes",
      "-f",
      "NAME,TYPE,DEVICE",
      "connection",
      "show",
      "--active",
    ]);
    const connections = String(activeOutput.stdout || "")
      .split("\n")
      .flatMap((line) => {
        if (!line.trim()) return [];
        const [name = "", rawType = "", device = ""] = splitTerseLine(line);
        if (!device.trim()) return [];
        return [{ name: cleanText(name), rawType: cleanText(rawType), device: cleanText(device) }];
      });
    const cellular = await cellularStatus(connections);
    if (!connections.length) return { ...offlineNetwork(), cellular };

    let defaultDevice = "";
    try {
      const route = await run("ip", ["route", "show", "default"]);
      const routes = String(route.stdout || "").split("\n").filter(line => /^default\s/.test(line));
      routes.sort((a, b) => Number(/\bmetric\s+(\d+)/.exec(a)?.[1] || 0) - Number(/\bmetric\s+(\d+)/.exec(b)?.[1] || 0));
      defaultDevice = /\bdev\s+(\S+)/.exec(routes[0] || "")?.[1] || "";
    } catch {
      defaultDevice = "";
    }
    const connection =
      connections.find(({ device }) => device === defaultDevice) ||
      connections.find(({ rawType }) => connectionType(rawType) === "cellular") ||
      connections[0];
    const type = connectionType(connection.rawType || connection.device);
    let wifiSsid = type === "wifi" ? connection.name : null;
    let wifiSignalPercent = null;
    let estimatedDownlinkMbps = null;

    if (type === "wifi") {
      try {
        const wifi = await run("nmcli", [
          "-t",
          "-e",
          "yes",
          "-f",
          "ACTIVE,SSID,SIGNAL,RATE",
          "device",
          "wifi",
          "list",
          "--rescan",
          "no",
          "ifname",
          connection.device,
        ]);
        for (const line of String(wifi.stdout || "").split("\n")) {
          const [active = "", ssid = "", signal = "", rate = ""] =
            splitTerseLine(line);
          if (active.toLowerCase() !== "yes" && active !== "*") continue;
          wifiSsid = cleanText(ssid) || wifiSsid;
          wifiSignalPercent = percent(signal);
          estimatedDownlinkMbps = speedMbps(rate);
          break;
        }
      } catch {
        // The active connection name remains a useful fallback for the SSID.
      }
    } else if (type === "ethernet") {
      try {
        estimatedDownlinkMbps = positiveNumber(
          await readFile(`/sys/class/net/${connection.device}/speed`, "utf8"),
        );
      } catch {
        estimatedDownlinkMbps = null;
      }
    }

    return { ...networkResult({
      online: true,
      type,
      wifiSsid,
      wifiSignalPercent,
      estimatedDownlinkMbps,
    }), cellular };
  }

  // A separate read-only inventory; no PIN entry, slot switching or radio changes.
  const mobileHardwareScript = path.join(
    process.resourcesPath && __dirname.includes("app.asar")
      ? path.join(process.resourcesPath, "helpers") : path.join(__dirname, "balena"),
    "mobile-hardware.py",
  );
  let hardwarePending = null;
  async function mobileHardware() {
    if (platform !== "linux") return null;
    if (hardwarePending) return hardwarePending;
    hardwarePending = (async () => {
      try {
        const { stdout } = await run("python3", [mobileHardwareScript], 12_000);
        const value = parseJson(stdout);
        return value && ["available", "error"].includes(value.status) && Array.isArray(value.modems)
          ? value : { status: "error", checkedAt: new Date(now()).toISOString(), modems: [] };
      } catch {
        return { status: "error", checkedAt: new Date(now()).toISOString(), modems: [] };
      }
    })();
    try { return await hardwarePending; }
    finally { hardwarePending = null; }
  }

  async function modemPresent() {
    if (platform !== "linux") return null;
    try {
      // Inventory includes disconnected/unavailable modems, unlike active connections.
      const { stdout } = await run("nmcli", ["-t", "-e", "yes", "-f", "DEVICE,TYPE", "device", "status"]);
      return String(stdout || "").split("\n").some(line =>
        connectionType(splitTerseLine(line)[1]) === "cellular");
    } catch {
      // A missing command or inaccessible host D-Bus is not evidence of absent hardware.
      return null;
    }
  }

  async function macBattery() {
    const { stdout } = await run("/usr/bin/pmset", ["-g", "batt"]);
    const text = String(stdout || "");
    const batteryPercent = percent(/(\d{1,3})%/.exec(text)?.[1]);
    if (batteryPercent === null) return unavailableBattery();
    return {
      available: true,
      percent: batteryPercent,
      charging: /;\s*(?:charging|charged|finishing charge)\b/i.test(text),
    };
  }

  async function macNetwork() {
    const [route, ports] = await Promise.all([
      run("/sbin/route", ["-n", "get", "default"]),
      run("/usr/sbin/networksetup", ["-listallhardwareports"]),
    ]);
    const primaryInterface = /^\s*interface:\s*(\S+)/im.exec(
      String(route.stdout || ""),
    )?.[1];
    if (!primaryInterface) return fallbackNetwork(networkInterfaces);
    const portBlocks = String(ports.stdout || "").split(/\n\s*\n/);
    let wifiInterface = "";
    for (const block of portBlocks) {
      const hardwarePort = /^Hardware Port:\s*(.+)$/im.exec(block)?.[1] || "";
      const device = /^Device:\s*(\S+)/im.exec(block)?.[1] || "";
      if (/wi-?fi|airport/i.test(hardwarePort)) wifiInterface = device;
    }
    let type = primaryInterface === wifiInterface
      ? "wifi"
      : connectionType(primaryInterface);
    if (type === "unknown" && /^en\d+$/.test(primaryInterface)) type = "ethernet";
    let wifiSsid = null;
    let estimatedDownlinkMbps = null;

    if (type === "wifi") {
      try {
        const wifi = await run("/usr/sbin/networksetup", [
          "-getairportnetwork",
          primaryInterface,
        ]);
        const output = String(wifi.stdout || "").trim();
        if (!/not associated|nicht verbunden/i.test(output)) {
          wifiSsid = cleanText(output.replace(/^[^:]*:\s*/, "")) || null;
        }
      } catch {
        wifiSsid = null;
      }
    } else if (type === "ethernet") {
      try {
        const media = await run("/sbin/ifconfig", [primaryInterface]);
        const baseRate = /(\d+(?:\.\d+)?)base/i.exec(String(media.stdout || ""));
        estimatedDownlinkMbps = baseRate ? positiveNumber(baseRate[1]) : null;
      } catch {
        estimatedDownlinkMbps = null;
      }
    }

    return networkResult({
      online: true,
      type,
      wifiSsid,
      estimatedDownlinkMbps,
    });
  }

  async function windowsBattery() {
    const script = [
      "$battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1",
      "if ($null -eq $battery) { [Console]::Out.Write('null'); exit 0 }",
      "$result = [ordered]@{ percent = [int]$battery.EstimatedChargeRemaining; status = [int]$battery.BatteryStatus }",
      "[Console]::Out.Write(($result | ConvertTo-Json -Compress))",
    ].join("; ");
    const { stdout } = await run("powershell.exe", [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      script,
    ]);
    const battery = parseJson(stdout);
    const batteryPercent = percent(battery?.percent);
    if (batteryPercent === null) return unavailableBattery();
    return {
      available: true,
      percent: batteryPercent,
      charging: [2, 6, 7, 8, 9, 11].includes(Number(battery.status)),
    };
  }

  async function windowsNetwork() {
    const script = [
      "$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1",
      "if ($null -eq $route) { [Console]::Out.Write('null'); exit 0 }",
      "$adapter = Get-NetAdapter -InterfaceIndex $route.InterfaceIndex -ErrorAction SilentlyContinue",
      "if ($null -eq $adapter) { [Console]::Out.Write('null'); exit 0 }",
      "$adapter | Select-Object Name,InterfaceDescription,LinkSpeed,MediaType,NdisPhysicalMedium | ConvertTo-Json -Compress | ForEach-Object { [Console]::Out.Write($_) }",
    ].join("; ");
    const { stdout } = await run("powershell.exe", [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      script,
    ]);
    const adapter = parseJson(stdout);
    if (!adapter) return fallbackNetwork(networkInterfaces);
    let type = connectionType(
      `${adapter.NdisPhysicalMedium || ""} ${adapter.MediaType || ""} ${adapter.Name || ""} ${adapter.InterfaceDescription || ""}`,
    );
    let wifiSsid = null;
    let wifiSignalPercent = null;
    if (type === "wifi" || type === "unknown") {
      try {
        const networks = await windowsWifi();
        const active = Array.isArray(networks?.networks)
          ? networks.networks.find((network) => network?.active)
          : null;
        if (active) {
          type = "wifi";
          wifiSsid = cleanText(active.ssid) || null;
          wifiSignalPercent = percent(active.signal);
        }
      } catch {
        // Adapter metadata still identifies most Windows network types.
      }
    }
    return networkResult({
      online: true,
      type,
      wifiSsid,
      wifiSignalPercent,
      estimatedDownlinkMbps: speedMbps(adapter.LinkSpeed),
    });
  }

  async function battery() {
    try {
      if (platform === "linux") return await linuxBattery();
      if (platform === "darwin") return await macBattery();
      if (platform === "win32") return await windowsBattery();
    } catch {
      return unavailableBattery();
    }
    return unavailableBattery();
  }

  async function network() {
    try {
      if (platform === "linux") return await linuxNetwork();
      if (platform === "darwin") return await macNetwork();
      if (platform === "win32") return await windowsNetwork();
    } catch {
      return fallbackNetwork(networkInterfaces);
    }
    return fallbackNetwork(networkInterfaces);
  }

  // os.cpus() and /proc/meminfo describe the device, even in the Balena container.
  const system = options.system || os;
  const statfs = options.statfs || fs.statfs.bind(fs);
  const balena = options.balena ?? (process.env.BALENA_KIOSK === "1");
  let previousCpu = system.cpus();

  async function performance() {
    const cpus = system.cpus();
    let total = 0;
    let idle = 0;
    if (cpus.length === previousCpu.length) {
      cpus.forEach((cpu, index) => {
        for (const key of Object.keys(cpu.times)) {
          total += cpu.times[key] - previousCpu[index].times[key];
        }
        idle += cpu.times.idle - previousCpu[index].times.idle;
      });
    }
    previousCpu = cpus;
    let memoryTotalBytes = system.totalmem();
    let memoryAvailableBytes = platform === "linux" ? null : system.freemem();
    let temperatureCelsius = null;
    if (platform === "linux") {
      try {
        const info = String(await readFile("/proc/meminfo", "utf8"));
        const totalKb = /^MemTotal:\s+(\d+)\s+kB/m.exec(info);
        const availableKb = /^MemAvailable:\s+(\d+)\s+kB/m.exec(info);
        if (totalKb) memoryTotalBytes = Number(totalKb[1]) * 1024;
        if (availableKb) memoryAvailableBytes = Number(availableKb[1]) * 1024;
      } catch { /* Older kernels may not expose available RAM. */ }
      try {
        const zones = await readdir("/sys/class/thermal");
        for (const zone of zones.filter((entry) => /^thermal_zone\d+$/.test(entry)).sort()) {
          const base = `/sys/class/thermal/${zone}`;
          const type = String(await readFile(`${base}/type`, "utf8")).trim();
          if (!/cpu|soc|bcm|x86_pkg/i.test(type)) continue;
          const value = Number(String(await readFile(`${base}/temp`, "utf8")).trim()) / 1000;
          if (Number.isFinite(value) && value > 0 && value < 150) {
            temperatureCelsius = value;
            break;
          }
        }
      } catch { /* Temperature sensors are optional. */ }
    }
    // /data is the persistent Balena data partition, not the image overlay.
    const diskPath = balena ? "/data" : path.parse(system.homedir()).root;
    let diskTotalBytes = null;
    let diskAvailableBytes = null;
    try {
      const disk = await statfs(diskPath);
      if (disk.blocks > 0 && disk.bsize > 0) {
        diskTotalBytes = disk.blocks * disk.bsize;
        diskAvailableBytes = disk.bavail * disk.bsize;
      }
    } catch { /* Missing mounts must not interrupt other diagnostics. */ }
    return {
      sampledAt: new Date().toISOString(),
      source: balena ? "balena" : "native",
      cpuUsagePercent: total > 0 && idle >= 0 ? Math.max(0, Math.min(100, (1 - idle / total) * 100)) : null,
      cpuCores: cpus.length || null,
      cpuModel: cleanText(cpus[0]?.model) || null,
      cpuArchitecture: cleanText(system.arch?.()) || null,
      memoryTotalBytes,
      memoryAvailableBytes,
      diskTotalBytes,
      diskAvailableBytes,
      diskPath,
      temperatureCelsius,
      uptimeSeconds: system.uptime(),
    };
  }

  async function get() {
    const [batteryState, networkState, performanceState, modem, hardware, sms] = await Promise.all([
      battery(),
      network(),
      performance().catch(() => null),
      modemPresent(),
      mobileHardware(),
      options.sms?.(),
    ]);
    return {
      battery: batteryState,
      network: {
        ...networkState,
        ...(sms ? { sms } : {}),
        ...(hardware ? { mobileHardware: hardware } : {}),
        modemPresent: networkState.type === "cellular" || networkState.cellular?.connected || hardware?.modems?.length ? true : modem,
      },
      performance: performanceState,
    };
  }

  return { get };
}

module.exports = {
  connectionType,
  createNativeDiagnosticsController,
  speedMbps,
};
