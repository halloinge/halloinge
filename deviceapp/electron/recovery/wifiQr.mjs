/* global TextEncoder */
// WIFI payload convention: https://github.com/zxing/zxing/wiki/Barcode-Contents
// No QR content is evaluated, navigated to, logged, or sent off the device.
export function parseWifiQr(text) {
  if (typeof text !== "string" || !text.startsWith("WIFI:") || text.length > 4096 || text.includes("\0")) {
    throw new Error("Das ist kein WLAN-QR-Code. Halte den WLAN-Code vom Router oder Smartphone vor die Kamera.");
  }
  const fields = new Map();
  let field = "";
  let escaped = false;
  for (const character of `${text.slice(5)};`) {
    if (escaped) { field += character; escaped = false; }
    else if (character === "\\") escaped = true;
    else if (character === ";") {
      if (field) {
        const separator = field.indexOf(":");
        if (separator < 1) throw new Error("Der WLAN-QR-Code ist unvollständig. Bitte verwende einen anderen Code.");
        const key = field.slice(0, separator);
        if (fields.has(key)) throw new Error("Der WLAN-QR-Code enthält widersprüchliche Angaben. Bitte verwende einen anderen Code.");
        fields.set(key, field.slice(separator + 1));
      }
      field = "";
    } else field += character;
  }
  if (field || escaped) throw new Error("Der WLAN-QR-Code ist unvollständig. Bitte verwende einen anderen Code.");
  const ssid = fields.get("S") || "";
  if (!ssid.trim() || new TextEncoder().encode(ssid).length > 32) throw new Error("Der WLAN-Name im QR-Code ist ungültig.");
  const type = (fields.get("T") || "nopass").toUpperCase();
  const security = { WPA: "wpa", WPA2: "wpa", WPA3: "wpa3", SAE: "wpa3", WEP: "wep", NOPASS: "none", OWE: "owe", "WPA2-EAP": "enterprise" }[type];
  if (!security) throw new Error("Die Sicherheit dieses WLAN-Codes wird nicht unterstützt. Bitte richte das WLAN manuell ein.");
  if (security === "enterprise" && ((fields.get("E") || "PEAP").toUpperCase() !== "PEAP" ||
      (fields.get("PH2") || "MSCHAPV2").toUpperCase() !== "MSCHAPV2" || fields.get("A"))) {
    throw new Error("Dieses Firmennetz benötigt weitere Einstellungen. Bitte wende dich an die Administration.");
  }
  const passphrase = ["none", "owe"].includes(security) ? "" : fields.get("P") || "";
  const identity = security === "enterprise" ? fields.get("I") || "" : "";
  if (passphrase.length > 256 || identity.length > 256) throw new Error("Die Zugangsdaten im QR-Code sind zu lang.");
  return { ssid, security, passphrase, identity, hidden: (fields.get("H") || "").toLowerCase() === "true" };
}
