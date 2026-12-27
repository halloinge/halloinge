function getShellConfig({ env = process.env, isPackaged = false } = {}) {
  const url = new URL(env.KIOSK_URL || env.AVATARMEDIKI_APP_URL ||
    (isPackaged ? "https://omat.wirewire.de/" : "http://127.0.0.1:3203"));
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("KIOSK_URL must be an HTTP(S) URL without credentials.");
  }
  const origins = new Set([url.origin]);
  // The configured OMAT HTTP URL redirects to HTTPS. Trust only the upgrade
  // of this exact host, never a redirect to an unrelated origin.
  if (url.protocol === "http:") {
    const secure = new URL(url);
    secure.protocol = "https:";
    origins.add(secure.origin);
  }
  const debugOverlayEnabled = ["1", "true"].includes(
    env.KIOSK_DEBUG_GUI?.trim().toLowerCase(),
  );
  return { url: url.toString(), origins, debugOverlayEnabled };
}

function isTrustedAppUrl(value, origins) {
  try { return origins.has(new URL(value).origin); } catch { return false; }
}

function isTrustedShellSender(event, window, origins, recoveryUrl) {
  return !!window && !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame &&
    (isTrustedAppUrl(event.senderFrame.url, origins) || event.senderFrame.url === recoveryUrl);
}

module.exports = { getShellConfig, isTrustedAppUrl, isTrustedShellSender };
