import { execFile } from "node:child_process";

export type WifiNetwork = {
  ssid: string;
  security: "none" | "wep" | "wpa" | "enterprise" | string;
  signal?: number;
  active?: boolean;
};

export const MOCK_WIFI_NETWORKS: WifiNetwork[] = [
  { ssid: "Praxis-WLAN", security: "wpa", signal: 96, active: true },
  { ssid: "MediKi-Setup", security: "wpa", signal: 88 },
  { ssid: "Pflegezimmer 2", security: "enterprise", signal: 74 },
  { ssid: "Gastnetz", security: "none", signal: 61 },
  { ssid: "Demo-IoT", security: "wpa", signal: 43 },
];

export function isMockWifiNetworkSsid(ssid: string): boolean {
  return MOCK_WIFI_NETWORKS.some((network) => network.ssid === ssid);
}

function runNmcli(args: string[], timeout = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "nmcli",
      args,
      { timeout, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr.trim() || error.message));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function splitTerseLine(line: string): string[] {
  const values: string[] = [];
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

function normalizeSecurity(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "--") return "none";
  if (normalized.includes("802.1x") || normalized.includes("eap")) {
    return "enterprise";
  }
  if (normalized.includes("wpa")) return "wpa";
  if (normalized.includes("wep")) return "wep";
  return value.trim();
}

export async function listWifiNetworks(): Promise<WifiNetwork[]> {
  const stdout = await runNmcli([
    "-t",
    "-e",
    "yes",
    "-f",
    "SSID,SECURITY,SIGNAL,IN-USE",
    "device",
    "wifi",
    "list",
    "--rescan",
    "yes",
  ]);
  const bySsid = new Map<string, WifiNetwork>();
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    const [rawSsid = "", rawSecurity = "", rawSignal = "", rawActive = ""] =
      splitTerseLine(line);
    const ssid = rawSsid.trim();
    if (!ssid) continue;
    const parsedSignal = Number.parseInt(rawSignal, 10);
    const network: WifiNetwork = {
      ssid,
      security: normalizeSecurity(rawSecurity),
      signal: Number.isFinite(parsedSignal) ? parsedSignal : undefined,
      active: rawActive.trim() === "*",
    };
    const previous = bySsid.get(ssid);
    if (!previous || (network.signal ?? 0) > (previous.signal ?? 0)) {
      bySsid.set(ssid, network);
    }
  }
  return [...bySsid.values()].sort(
    (left, right) =>
      Number(right.active) - Number(left.active) ||
      (right.signal ?? 0) - (left.signal ?? 0) ||
      left.ssid.localeCompare(right.ssid),
  );
}

export async function connectWifiNetwork(input: {
  ssid: string;
  identity?: string;
  passphrase?: string;
  security?: string;
}): Promise<void> {
  const security = normalizeSecurity(input.security || "");
  await runNmcli(["radio", "wifi", "on"], 10_000);

  if (security === "enterprise") {
    const connectionName = `avatarmediki-${input.ssid}`;
    await runNmcli(["connection", "delete", connectionName], 10_000).catch(
      () => undefined,
    );
    await runNmcli([
      "connection",
      "add",
      "type",
      "wifi",
      "ifname",
      "*",
      "con-name",
      connectionName,
      "ssid",
      input.ssid,
      "wifi-sec.key-mgmt",
      "wpa-eap",
      "802-1x.eap",
      "peap",
      "802-1x.phase2-auth",
      "mschapv2",
      "802-1x.identity",
      input.identity || "",
      "802-1x.password",
      input.passphrase || "",
    ]);
    await runNmcli(["connection", "up", connectionName], 30_000);
    return;
  }

  const args = ["device", "wifi", "connect", input.ssid];
  if (security !== "none" || (!input.security && input.passphrase)) {
    args.push("password", input.passphrase || "");
  }
  await runNmcli(args, 30_000);
}
