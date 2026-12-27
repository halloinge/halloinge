const http = require("node:http");
const { timingSafeEqual, randomUUID } = require("node:crypto");
const { isIP } = require("node:net");

const COMMANDS = require("./controlCommands.json");
function parseControlConfig(value) {
  if (!value || value.enabled !== true) return null;
  if (typeof value.token !== "string" || !/^[a-f0-9]{64}$/.test(value.token)) {
    throw new Error("omat-control.json: token must be 64 lowercase hex characters.");
  }
  const host = value.host ?? "127.0.0.1";
  const port = value.port ?? 3210;
  if (!isIP(host) || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("omat-control.json: invalid IP address or port.");
  }
  return { host, port, token: value.token };
}

function createDeviceControl({ config, execute, stateStore }) {
  const streams = new Set();
  const broadcast = snapshot => {
    const event = `event: state\ndata: ${JSON.stringify(snapshot)}\n\n`;
    for (const stream of streams) {
      if (!stream.write(event)) stream.destroy();
    }
  };
  const unsubscribe = stateStore?.subscribe(broadcast);
  let busy = false;
  const server = http.createServer(async (request, response) => {
    const reply = (status, body) => {
      if (response.destroyed) return;
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(body));
    };
    const fail = (status, code) => reply(status, { ok: false, error: { code } });
    const expected = Buffer.from(`Bearer ${config.token}`);
    const supplied = Buffer.from(request.headers.authorization || "");
    // This endpoint is for server-to-server use, never cross-origin browser calls.
    if (request.headers.origin || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      fail(401, "unauthorized"); return;
    }
    if (request.method === "GET" && request.url === "/api/v1/events" && stateStore) {
      if (streams.size >= 8) { fail(429, "too_many_subscribers"); return; }
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      response.write(`event: state\ndata: ${JSON.stringify(stateStore.get())}\n\n`);
      streams.add(response);
      let timer;
      const heartbeat = () => {
        if (!response.write(`event: state\ndata: ${JSON.stringify(stateStore.get())}\n\n`)) { response.destroy(); return; }
        timer = setTimeout(heartbeat, 10_000);
      };
      timer = setTimeout(heartbeat, 10_000);
      response.on("close", () => { clearTimeout(timer); streams.delete(response); });
      return;
    }
    if (request.method === "GET" && request.url === "/api/v1/state" && stateStore) {
      const snapshot = stateStore.get();
      reply(snapshot.ok ? 200 : 503, snapshot);
      return;
    }
    let command;
    if (request.method === "GET" && request.url === "/api/v1/state") command = { name: "state", arguments: {} };
    else if (request.method === "GET" && request.url === "/api/v1/capabilities") command = { name: "capabilities", arguments: {} };
    else if (request.method === "POST" && request.url === "/api/v1/commands") {
      if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") { fail(415, "json_required"); return; }
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of request) {
          length += chunk.length;
          if (length > 8192) { fail(413, "payload_too_large"); return; }
          chunks.push(chunk);
        }
        command = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!command || Object.keys(command).some(key => !["name", "arguments", "expectedAppId"].includes(key)) ||
          !COMMANDS.includes(command.name) || !command.arguments ||
          typeof command.arguments !== "object" || Array.isArray(command.arguments)) throw new Error();
        const relative = ["go_back", "control_current_app"].includes(command.name);
        if ((relative && (typeof command.expectedAppId !== "string" || !command.expectedAppId || command.expectedAppId.length > 120)) ||
          (!relative && command.expectedAppId !== undefined)) throw new Error();
      } catch { fail(400, "invalid_command"); return; }
    } else { fail(404, "not_found"); return; }
    if (busy) { fail(409, "busy"); return; }
    busy = true;
    try {
      const result = await execute(command);
      reply(result.ok ? 200 : 422, result);
    } catch (error) {
      fail(error.code === "timeout" ? 504 : 503, error.code === "timeout" ? "timeout" : "device_unavailable");
    } finally { busy = false; }
  });
  server.on("close", () => unsubscribe?.());
  server.closeEventStreams = () => { for (const stream of streams) stream.end(); };
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.maxConnections = 16;
  return server;
}

// A single, acknowledged in-flight command. Nothing is queued for offline devices.
function createRendererControl({ ipcMain, getWindow, assertTrustedRenderer, timeoutMs = 8000, stateStore }) {
  let ready = false;
  let pending = null;
  const reset = () => {
    ready = false;
    stateStore?.reset();
    pending?.reject(Object.assign(new Error("unavailable"), { code: "unavailable" }));
    pending = null;
  };
  ipcMain.handle("device-control:ready", (event, enabled) => {
    assertTrustedRenderer(event);
    ready = enabled === true;
    if (!ready) stateStore?.reset();
  });
  ipcMain.handle("device-control:state", (event, snapshot) => {
    assertTrustedRenderer(event);
    if (ready) stateStore?.publish(snapshot);
  });
  ipcMain.handle("device-control:result", (event, id, result) => {
    assertTrustedRenderer(event);
    if (pending?.id === id) pending.resolve(result);
  });
  return {
    reset,
    execute(command) {
      const window = getWindow();
      if (!ready || !window || window.isDestroyed() || window.webContents.isCrashed() || pending) {
        return Promise.reject(new Error("unavailable"));
      }
      return new Promise((resolve, reject) => {
        const id = randomUUID();
        const timer = setTimeout(() => {
          // Require a fresh renderer subscription after a timeout; a late action
          // may still finish, so do not accept another command into that session.
          ready = false;
          stateStore?.reset();
          pending?.reject(Object.assign(new Error("timeout"), { code: "timeout" }));
        }, timeoutMs);
        const finish = (callback, value) => { clearTimeout(timer); pending = null; callback(value); };
        pending = { id, resolve: value => finish(resolve, value), reject: error => finish(reject, error) };
        try { window.webContents.send("device-control:command", { id, deadline: Date.now() + timeoutMs, ...command }); }
        catch (error) { pending.reject(error); }
      });
    },
    dispose() { reset(); ipcMain.removeHandler("device-control:ready"); ipcMain.removeHandler("device-control:result"); ipcMain.removeHandler("device-control:state"); },
  };
}
function projectState(value) {
  if (!value?.app || !value.audio?.radio || !value.media?.spotify || !value.activity) return null;
  const text = item => typeof item === "string" ? item.slice(0, 240) : null;
  const percent = item => Number.isFinite(item) && item >= 0 && item <= 100 ? item : null;
  return {
    app: { id: text(value.app.id), label: text(value.app.label), path: text(value.app.path) },
    activeApplication: value.activeApplication ? { id: text(value.activeApplication.id), label: text(value.activeApplication.label) } : null,
    audio: {
      volumePercent: percent(value.audio.volumePercent), muted: value.audio.muted === true,
      radio: { stationId: text(value.audio.radio.stationId), stationName: text(value.audio.radio.stationName), playbackState: text(value.audio.radio.playbackState) },
    },
    media: {
      spotify: { available: value.media.spotify.available === true, playbackState: text(value.media.spotify.playbackState), title: text(value.media.spotify.title), artist: text(value.media.spotify.artist) },
      youtube: { title: text(value.media.youtube?.title), playbackState: text(value.media.youtube?.playbackState) },
    },
    brightness: { available: value.brightness?.available === true, percent: percent(value.brightness?.percent) },
    activity: { cameraActive: value.activity.cameraActive === true, callPhase: text(value.activity.callPhase), assistantActive: value.activity.assistantActive === true },
  };
}

function createStateStore({ now = Date.now, staleAfterMs = 30_000 } = {}) {
  let state = null;
  let receivedAt = 0;
  let revision = 0;
  let signature = "";
  const listeners = new Set();
  const get = () => state && now() - receivedAt < staleAfterMs
    ? { ok: true, available: true, revision, updatedAt: new Date(receivedAt).toISOString(), ...state }
    : { ok: false, available: false, revision, error: { code: "device_unavailable" } };
  const notify = () => { for (const listener of listeners) listener(get()); };
  return {
    get,
    publish(value) {
      const projected = projectState(value);
      if (!projected) return;
      const next = JSON.stringify(projected);
      const changed = signature !== next || !get().ok;
      state = JSON.parse(next);
      signature = next;
      receivedAt = now();
      if (changed) { revision++; notify(); }
    },
    reset() { state = null; signature = ""; revision++; notify(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}
module.exports = { COMMANDS, parseControlConfig, createDeviceControl, createRendererControl, createStateStore };
