interface PairingPayload {
  pairingId: string;
  pairingSecret: string;
}

const pairingIdPattern = /^[a-f\d]{32}$/i;
const pairingSecretPattern = /^[a-f\d]{64}$/i;

const textFromScanResult = (value: any): string => {
  if (typeof value === "string") return value;
  if (typeof value?.getText === "function") return value.getText();
  if (typeof value?.text === "string") return value.text;
  return "";
};

export const parseDevicePairingCode = (value: unknown): PairingPayload => {
  const text = textFromScanResult(value).trim();
  if (!text) throw new Error("Der QR-Code enthält keine Verbindungsdaten.");

  let pairingId: string;
  let pairingSecret: string;

  try {
    const json = JSON.parse(text);
    pairingId = String(json.pairingId || "");
    pairingSecret = String(json.pairingSecret || "");
  } catch {
    try {
      const url = new URL(text);
      pairingId = url.searchParams.get("pairingId") || "";
      pairingSecret = url.searchParams.get("pairingSecret") || "";
    } catch {
      const params = new URLSearchParams(text);
      pairingId = params.get("pairingId") || "";
      pairingSecret = params.get("pairingSecret") || "";
    }
  }

  if (!pairingIdPattern.test(pairingId) || !pairingSecretPattern.test(pairingSecret)) {
    throw new Error("Ungültiger Verbindungscode.");
  }

  return { pairingId, pairingSecret };
};
