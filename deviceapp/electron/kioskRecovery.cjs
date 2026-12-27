/* global AbortSignal */
const { pathToFileURL } = require("node:url");

function createKioskLoader({ window, url, recoveryFile, fetchUrl = fetch, retryMs = 10_000 }) {
  const recoveryUrl = pathToFileURL(recoveryFile).href;
  let timer;
  let busy = false;
  let stopped = false;
  let pendingRetry = null;
  let autoRetry = true;

  function schedule() {
    clearTimeout(timer);
    if (!stopped && autoRetry) timer = setTimeout(() => void retry(false), retryMs);
  }

  async function load() {
    if (busy || stopped || window.isDestroyed()) return false;
    busy = true;
    let timeout;
    try {
      await Promise.race([
        window.loadURL(url),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            window.webContents.stop();
            reject(new Error("Kiosk page timed out"));
          }, 20_000);
        }),
      ]);
      return true;
    } catch {
      if (!stopped && !window.isDestroyed()) {
        if (window.webContents.getURL() !== recoveryUrl) await window.loadFile(recoveryFile);
        schedule();
      }
      return false;
    } finally {
      clearTimeout(timeout);
      busy = false;
    }
  }

  function retry(manual = true) {
    if (pendingRetry) return pendingRetry;
    pendingRetry = probeAndLoad(manual).finally(() => { pendingRetry = null; });
    return pendingRetry;
  }

  async function probeAndLoad(manual) {
    if (busy || stopped || window.isDestroyed() || (!manual && !autoRetry)) return false;
    clearTimeout(timer);
    // Probe without navigating so a failed retry preserves the Wi-Fi form.
    try {
      const response = await fetchUrl(url, { signal: AbortSignal.timeout(5_000) });
      await response.body?.cancel();
      if (!response.ok) throw new Error("Kiosk unavailable");
      if (!manual && !autoRetry) return false;
      return await load();
    } catch {
      schedule();
      return false;
    }
  }

  return { load, retry,
    holdRecovery(hold) {
      autoRetry = !hold;
      clearTimeout(timer);
      if (autoRetry && window.webContents.getURL() === recoveryUrl) schedule();
    },
    stop() { stopped = true; clearTimeout(timer); },
  };
}

module.exports = { createKioskLoader };
