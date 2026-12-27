const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

function startRemoteDesktop({ env = process.env, spawnProcess = spawn, log = console.log } = {}) {
  const mode = (env.KIOSK_REMOTE_MODE || "off").trim().toLowerCase();
  const inactive = { stop() {}, done: Promise.resolve() };
  if (env.BALENA_KIOSK !== "1" || mode === "off") return inactive;
  if (!["view", "control"].includes(mode)) {
    log("[remote-desktop] Disabled: KIOSK_REMOTE_MODE must be off, view or control.");
    return inactive;
  }
  // Classic VNC authentication uses only eight bytes. Reject truncation and
  // line breaks (passwdfile treats a second line as a second password).
  const password = env.KIOSK_REMOTE_PASSWORD || "";
  if (!/^[\x21-\x7e]{8}$/.test(password)) {
    log("[remote-desktop] Disabled: KIOSK_REMOTE_PASSWORD needs exactly 8 printable ASCII characters without spaces.");
    return inactive;
  }

  const children = new Set();
  let directory;
  let stopped = false;
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });
  function stop() {
    if (stopped) return;
    stopped = true;
    for (const child of children) child.kill("SIGTERM");
    const forceStop = setTimeout(() => {
      for (const child of children) child.kill("SIGKILL");
    }, 2000);
    forceStop.unref();
    if (directory) fs.rmSync(directory, { recursive: true, force: true });
    if (!children.size) finish();
  }
  function launch(command, args) {
    const childEnv = { ...env };
    delete childEnv.KIOSK_REMOTE_PASSWORD;
    const child = spawnProcess(command, args, { env: childEnv, stdio: ["ignore", "inherit", "inherit"] });
    children.add(child);
    child.once("error", () => {
      log(`[remote-desktop] Cannot start ${command}; remote access stopped.`);
      stop();
    });
    child.once("close", () => {
      children.delete(child);
      if (!stopped) {
        log(`[remote-desktop] ${command} exited; remote access stopped. Restart next-pwa to retry.`);
        stop();
      }
      if (!children.size) finish();
    });
  }
  try {
    directory = fs.mkdtempSync(path.join(env.XDG_RUNTIME_DIR || os.tmpdir(), "omat-vnc-"));
    const passwordFile = path.join(directory, "password");
    fs.writeFileSync(passwordFile, `${password}\n`, { mode: 0o600 });
    launch("x11vnc", [
      "-norc", "-display", env.DISPLAY || ":0", "-localhost", "-listen", "127.0.0.1", "-no6",
      // LibVNCServer has a separate IPv6 listener; -no6 alone does not disable it.
      "-rfbport", "5900", "-rfbportv6", "0", "-passwdfile", passwordFile,
      "-forever", "-shared", "-noxdamage", "-repeat", "-xkb",
      "-nosel", "-noremote", "-novncconnect",
      ...(mode === "view" ? ["-viewonly"] : []),
    ]);
    launch("websockify", ["--web=/usr/share/novnc", "127.0.0.1:6080", "127.0.0.1:5900"]);
    log(`[remote-desktop] ${mode} mode on 127.0.0.1:6080 (Balena + SSH tunnel required).`);
  } catch {
    log("[remote-desktop] Startup failed; continuing without remote access.");
    stop();
  }
  return { stop, done };
}

if (require.main === module) {
  const service = startRemoteDesktop();
  const stop = () => service.stop();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  service.done.then(() => {
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
  });
}

module.exports = { startRemoteDesktop };
