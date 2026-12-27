import bootstrap from "./bootstrap.js?raw";
import sdk from "./worker.js?raw";
import { validJson } from "./json";

export type AppView = { type: "iframe"; html: string; css: string; script: string };
export type FrameControl = "previous" | "next" | "select";
export type Invoke = (payload: unknown) => Promise<unknown>;

interface Options {
  view: AppView;
  surface: "device" | "companion";
  invoke?: Invoke;
  controller?: boolean;
  onBack?: () => void;
  onError: () => void;
}

const permissions = [
  "camera", "microphone", "geolocation", "fullscreen", "payment", "usb",
  "clipboard-read", "clipboard-write", "display-capture", "autoplay", "picture-in-picture",
].map(name => name + " 'none'").join("; ");

function documentFor(nonce: string, device: boolean) {
  const csp = [
    "default-src 'none'", "base-uri 'none'", "connect-src 'none'", "form-action 'none'",
    "frame-src 'none'", "object-src 'none'", "worker-src blob:",
    "script-src 'nonce-" + nonce + "'", "style-src 'nonce-" + nonce + "'",
  ].join("; ");
  // Never interpolate release content in srcdoc. Send the view only after
  // receiving a fresh, frame-specific port from the trusted bootstrap.
  return `<!doctype html><html lang="de"><head>
<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<style nonce="${nonce}">
  * { box-sizing: border-box }
  body { margin: 0; padding: 1rem; overflow-wrap: anywhere;
    font: ${device ? "clamp(22px, 2.4vw, 36px)" : "17px"}/1.4 system-ui, sans-serif;
    ${device ? "color: #fff; background: #090b10" : "color: #11203b; background: #fff"} }
  input, button { font: inherit; max-width: 100%; margin: .25em; padding: .5em .9em;
    border-radius: .5em; border: 2px solid #71819d; min-height: ${device ? 64 : 48}px }
  button { cursor: pointer; color: white; font-weight: 650; background: #195bc7 }
  :focus-visible, [data-selected] { outline: 4px solid #efae39 !important; outline-offset: 3px !important }
</style></head><body><script nonce="${nonce}">${bootstrap}</script></body></html>`;
}

export function mountFrame(frame: HTMLIFrameElement, options: Options) {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, "0")).join("");
  let port: MessagePort | undefined;
  let closed = false;
  let busy = false;
  const calls: number[] = [];
  const watchdog = setTimeout(fail, 8000);
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(watchdog);
    window.removeEventListener("message", connect);
    port?.close();
    // Destroy the nested worker and document even when the parent reuses the element.
    frame.removeAttribute("srcdoc");
  }
  function fail() {
    if (closed) return;
    close();
    options.onError();
  }
  async function receive({ data }: MessageEvent) {
    if (closed) return;
    if (data?.type === "ready") return clearTimeout(watchdog);
    if (data?.type === "back") return options.onBack?.();
    if (busy || data?.type !== "invoke") return fail();
    const now = performance.now();
    while (calls.length && calls[0] < now - 60_000) calls.shift();
    if (calls.length >= 30) return fail();
    calls.push(now);
    busy = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!options.invoke || !validJson(data.payload, 12 * 1024)) throw new Error();
      const result = await Promise.race([
        options.invoke(data.payload),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error()), 14_000);
        }),
      ]);
      if (!validJson(result, 16 * 1024)) throw new Error();
      if (!closed) port?.postMessage({ type: "response", ok: true, result });
    } catch {
      if (!closed) port?.postMessage({ type: "response", ok: false });
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  function connect(event: MessageEvent) {
    if (closed || port || event.source !== frame.contentWindow || event.origin !== "null" ||
      event.data?.type !== "omat-ready" || event.data.nonce !== nonce || event.ports.length !== 1) return;
    window.removeEventListener("message", connect);
    port = event.ports[0];
    port.onmessage = receive;
    port.onmessageerror = fail;
    const { surface, view, controller = false } = options;
    port.postMessage({ type: "init", view, surface, sdk, controller });
  }
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", permissions);
  window.addEventListener("message", connect);
  frame.srcdoc = documentFor(nonce, options.surface === "device");
  return {
    close,
    control(action: FrameControl) {
      if (!closed) port?.postMessage({ type: "control", action });
    },
  };
}
