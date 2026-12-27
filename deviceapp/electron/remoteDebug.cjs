// Debug endpoints are local maintenance interfaces, never browser configuration.
function debugPort(value, name, log) {
  const text = value?.trim();
  if (!text) return null;
  const port = Number(text);
  if (!/^\d+$/.test(text) || port < 1024 || port > 65535 || [3007, 5900, 6080].includes(port)) {
    log(`[debug] ${name} ignored: use an unreserved TCP port from 1024 to 65535.`);
    return null;
  }
  return port;
}

function configureRemoteDebugging(app, {
  env = process.env,
  log = console.warn,
  openInspector = (port, host) => require("node:inspector").open(port, host, false),
} = {}) {
  const chromiumPort = debugPort(env.CHROMIUM_DEBUG_PORT, "CHROMIUM_DEBUG_PORT", log);
  if (chromiumPort) {
    app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
    app.commandLine.appendSwitch("remote-debugging-port", String(chromiumPort));
  }
  if (env.BALENA_KIOSK !== "1") return;
  const electronPort = debugPort(env.ELECTRON_DEBUG_PORT, "ELECTRON_DEBUG_PORT", log);
  if (!electronPort) return;
  if (electronPort === chromiumPort) {
    log("[debug] ELECTRON_DEBUG_PORT ignored: it must differ from CHROMIUM_DEBUG_PORT.");
    return;
  }
  try {
    // Do not wait for attachment: diagnostics must never hold up kiosk startup.
    openInspector(electronPort, "127.0.0.1");
  } catch {
    log("[debug] Main-process inspector unavailable; continuing kiosk startup.");
  }
}

module.exports = { configureRemoteDebugging };
