export type WifiNetwork = {
  ssid: string;
  security?: string;
  authentication?: string;
  encryption?: string;
  signal?: number;
  active?: boolean;
};

export function normalizeNetworks(value: unknown): WifiNetwork[] {
  const list: unknown[] = Array.isArray(value)
    ? value
    : value &&
        typeof value === "object" &&
        Array.isArray((value as { networks?: unknown }).networks)
      ? (value as { networks: unknown[] }).networks
      : [];

  const seen = new Set<string>();
  const networks: WifiNetwork[] = [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const network = item as Partial<WifiNetwork>;
    const ssid = String(network.ssid || "").trim();
    if (!ssid || seen.has(ssid)) continue;
    seen.add(ssid);
    networks.push({
      ssid,
      security: String(network.security || "none"),
      authentication:
        typeof network.authentication === "string"
          ? network.authentication
          : undefined,
      encryption:
        typeof network.encryption === "string" ? network.encryption : undefined,
      signal:
        typeof network.signal === "number" && Number.isFinite(network.signal)
          ? network.signal
          : undefined,
      active: Boolean(network.active),
    });
  }

  return networks;
}
