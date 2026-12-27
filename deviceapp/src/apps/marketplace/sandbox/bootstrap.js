/* global document, getComputedStyle, parent, MessageChannel, Worker, Blob, setInterval, clearInterval */
// Trusted, fixed code in an opaque sandbox. No package script ever executes
// in this document and only the trusted bootstrap holds the host MessagePort.
(() => {
  "use strict";
  const nonce = document.currentScript.nonce;
  const channel = new MessageChannel();
  const host = channel.port1;
  const root = document.createElement("div");
  document.body.append(root);
  let worker;
  let heartbeat;
  let initialized = false;
  let controller = false;
  let selected = 0;
  let pending = false;
  let remaining = 120;
  let unresponsive = 0;

  const stop = () => {
    clearInterval(heartbeat);
    worker?.terminate();
    host.postMessage({ type: "error" });
    host.close();
  };

  const tags = new Set("main section article header footer div span p strong em small b i h1 h2 h3 ol ul li label input button progress br hr table thead tbody tr th td output".split(" "));
  const identifier = /^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/;
  function render(html) {
    if (typeof html !== "string" || html.length > 32768) throw new Error();
    // Templates are inert. Rebuild a fresh HTML-only tree. In particular,
    // never adopt nodes, event handlers, URLs, navigation or form attributes.
    const template = document.createElement("template");
    template.innerHTML = html;
    let budget = 600;
    function copy(from, to, depth) {
      if (depth > 24) throw new Error();
      for (const node of from.childNodes) {
        if (--budget < 0) throw new Error();
        if (node.nodeType === 3) {
          to.append(node.data);
          continue;
        }
        const tag = node.localName;
        if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" || !tags.has(tag)) continue;
        const el = document.createElement(tag);
        for (const key of ["class", "aria-label", "aria-live", "title"]) {
          if (node.hasAttribute(key)) el.setAttribute(key, node.getAttribute(key).slice(0, 256));
        }
        if (identifier.test(node.id)) el.id = node.id;
        if (tag === "button") {
          el.type = "button";
          const action = node.getAttribute("data-action") || "";
          if (identifier.test(action)) el.dataset.action = action;
          el.disabled = !el.dataset.action || node.hasAttribute("disabled");
        } else if (tag === "input") {
          if (!identifier.test(node.name)) continue;
          el.name = node.name;
          el.type = node.type === "number" ? "number" : "text";
          el.maxLength = 512;
          el.value = node.value.slice(0, 512);
          el.placeholder = node.placeholder.slice(0, 128);
          el.autocomplete = "off";
          el.disabled = node.hasAttribute("disabled");
        } else if (tag === "label" && identifier.test(node.htmlFor)) {
          el.htmlFor = node.htmlFor;
        } else if (tag === "progress") {
          el.max = node.max;
          el.value = node.value;
        }
        copy(node, el, depth + 1);
        to.append(el);
      }
    }
    const fragment = document.createDocumentFragment();
    copy(template.content, fragment, 0);
    root.replaceChildren(fragment);
    selected = 0;
    highlight(0);
  }

  const controls = () => Array.from(root.querySelectorAll("button:enabled,input:enabled")).filter(el =>
    el.getClientRects().length && getComputedStyle(el).visibility === "visible");
  function highlight(delta) {
    if (!controller) return;
    const items = controls();
    selected = Math.max(0, Math.min(items.length - 1, selected + delta));
    for (const [index, item] of items.entries()) item.toggleAttribute("data-selected", index === selected);
    items[selected]?.scrollIntoView({ block: "nearest" });
  }
  function activate(el) {
    if (!el || el.disabled || pending) return;
    if (el.localName === "input") {
      el.focus();
      return;
    }
    if (!el.dataset.action) return;
    const values = Object.create(null);
    for (const field of root.querySelectorAll("input:enabled")) {
      values[field.name] = field.value.slice(0, 512);
    }
    worker.postMessage({ type: "action", action: el.dataset.action, values });
  }
  function control(action) {
    if (action === "previous") highlight(-1);
    if (action === "next") highlight(1);
    if (action === "select") activate(controls()[selected]);
  }
  root.addEventListener("click", event => {
    if (!event.isTrusted) return;
    const button = event.target.closest("button");
    if (button) activate(button);
  });
  document.addEventListener("keydown", event => {
    if (!event.isTrusted) return;
    if (["Escape", "ContextMenu", "Menu", "BrowserBack"].includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) host.postMessage({ type: "back" });
      return;
    }
    if (event.target.localName === "input" || event.altKey || event.metaKey || event.ctrlKey) return;
    if (["ArrowLeft", "ArrowRight", "Enter"].includes(event.key)) {
      event.preventDefault();
      if (event.repeat && event.key === "Enter") return;
      controller = true;
      control(event.key === "ArrowLeft" ? "previous" : event.key === "ArrowRight" ? "next" : "select");
    }
  });

  function receive({ data }) {
    try {
      if (--remaining < 0 || typeof data !== "string" || data.length > 131072) throw new Error();
      const message = JSON.parse(data);
      switch (message.type) {
        case "pong":
          unresponsive = 0;
          break;
        case "render":
          render(message.html);
          break;
        case "text": {
          if (typeof message.value !== "string" || message.value.length > 32768) throw new Error();
          const target = document.getElementById(message.id);
          if (target && root.contains(target)) target.textContent = message.value;
          break;
        }
        case "value":
          if (typeof message.value !== "string" || message.value.length > 512) throw new Error();
          for (const field of root.querySelectorAll("input")) {
            if (field.name === message.name) field.value = message.value;
          }
          break;
        case "invoke":
          if (pending || data.length > 13000) throw new Error();
          pending = true;
          host.postMessage({ type: "invoke", payload: message.payload });
          break;
        default:
          throw new Error();
      }
    } catch {
      stop();
    }
  }

  host.onmessage = ({ data }) => {
    try {
      if (data.type === "init" && !initialized) {
        initialized = true;
        controller = data.controller;
        const style = document.createElement("style");
        style.nonce = nonce;
        style.textContent = data.view.css;
        document.head.append(style);
        render(data.view.html);
        const blob = new Blob([data.sdk, "\n;(() => {\n", data.view.script, "\n})();"], { type: "text/javascript" });
        const url = URL.createObjectURL(blob);
        try {
          worker = new Worker(url, { name: data.surface });
        } finally {
          URL.revokeObjectURL(url);
        }
        worker.onmessage = receive;
        worker.onerror = event => {
          event.preventDefault();
          stop();
        };
        heartbeat = setInterval(() => {
          remaining = 120;
          if (!document.hidden && ++unresponsive > 5) return stop();
          worker.postMessage({ type: "ping" });
        }, 1000);
        host.postMessage({ type: "ready" });
      } else if (data.type === "response") {
        pending = false;
        worker.postMessage(data);
      } else if (data.type === "control") {
        controller = true;
        control(data.action);
      }
    } catch {
      stop();
    }
  };
  parent.postMessage({ type: "omat-ready", nonce }, "*", [channel.port2]);
})();
