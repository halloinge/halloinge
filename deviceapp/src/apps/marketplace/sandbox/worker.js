/* global self */
// This code and the package script execute in the untrusted worker. All
// requests are checked independently by the frame, host and API.
(() => {
  "use strict";
  const send = message => self.postMessage(JSON.stringify(message));
  for (const name of ["Worker", "SharedWorker", "BroadcastChannel", "WebTransport", "WebSocket", "fetch",
    "XMLHttpRequest", "importScripts", "EventSource", "RTCPeerConnection"]) {
    Object.defineProperty(self, name, { value: undefined });
  }
  let pending;
  let handler;
  const failed = () => new Error("Anfrage fehlgeschlagen.");
  const sdk = {
    surface: self.name,
    onAction(callback) {
      handler = callback;
    },
    render(html) {
      send({ type: "render", html });
    },
    text(id, value) {
      send({ type: "text", id, value: String(value) });
    },
    value(name, value) {
      send({ type: "value", name, value: String(value) });
    },
    invoke(payload) {
      return new Promise((resolve, reject) => {
        if (pending) throw failed();
        send({ type: "invoke", payload });
        pending = { resolve, reject };
      });
    },
  };
  Object.defineProperty(self, "omat", { value: Object.freeze(sdk) });
  self.addEventListener("message", async ({ data }) => {
    switch (data.type) {
      case "ping":
        send({ type: "pong" });
        break;
      case "action":
        if (typeof handler === "function") await handler(data.action, data.values);
        break;
      case "response":
        if (!pending) break;
        if (data.ok) pending.resolve(data.result);
        else pending.reject(failed());
        pending = undefined;
        break;
    }
  });
  self.addEventListener("unhandledrejection", event => {
    event.preventDefault();
    send({ type: "error" });
  });
})();
