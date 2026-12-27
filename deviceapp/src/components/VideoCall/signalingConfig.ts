export type CompanionCallConnection = {
  userId: string;
  signalingUrl: string;
  deviceId: string;
  deviceToken: string;
};

export function resolveCompanionCallConnection(input: {
  companionDeviceToken: string;
  deviceId: string;
  browserLocation: string;
}): CompanionCallConnection | null {
  const deviceToken = input.companionDeviceToken.trim();
  const deviceId = input.deviceId.trim();
  if (!/^avmk_[a-f0-9]{64}$/.test(deviceToken) || !/^[a-f0-9]{24}$/.test(deviceId)) return null;
  try {
    const url = new URL("/calls", input.browserLocation);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return { userId: "device." + deviceId, signalingUrl: url.href, deviceId, deviceToken };
  } catch {
    return null;
  }
}
