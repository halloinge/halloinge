import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

type Capture = {
  sender: RTCRtpSender; camera: MediaStreamTrack; display: MediaStream;
  channel: RTCDataChannel;
};

function notify(channel: RTCDataChannel, state: "probe" | "on" | "off") {
  try {
    if (channel.readyState !== "open") return false;
    channel.send("companion-screen." + state);
    return true;
  } catch { return false; }
}

// The display track belongs exclusively to this peer. The local camera stream
// (also used to create conference peers) never contains the captured screen.
export function useOutgoingScreen(peer: RefObject<RTCPeerConnection | null>, channel: RTCDataChannel | null) {
  const capture = useRef<Capture | null>(null);
  const epoch = useRef(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<"idle" | "selecting" | "active">("idle");
  const [error, setError] = useState("");
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

  const stop = useCallback(() => {
    epoch.current++;
    const active = capture.current;
    capture.current = null;
    setStatus("idle");
    if (!active) return;
    active.display.getTracks().forEach(track => track.stop());
    notify(active.channel, "off");
    void active.sender.replaceTrack(active.camera).catch(() => {
      if (active.camera.readyState === "live") setError("Die Kamera konnte nicht wieder aktiviert werden.");
    });
  }, []);

  useEffect(() => {
    setReady(false);
    setError("");
    if (!channel) return;
    const probe = () => notify(channel, "probe");
    const receive = (event: MessageEvent) => {
      if (event.data === "companion-screen.ready") setReady(true);
    };
    const close = () => { setReady(false); stop(); };
    channel.addEventListener("message", receive);
    channel.addEventListener("open", probe);
    channel.addEventListener("close", close);
    probe();
    return () => {
      channel.removeEventListener("message", receive);
      channel.removeEventListener("open", probe);
      channel.removeEventListener("close", close);
      stop();
    };
  }, [channel, stop]);

  const start = async () => {
    const connection = peer.current;
    const sender = connection?.getSenders().find(item => item.track?.kind === "video");
    const camera = sender?.track;
    if (!channel || !ready || !supported || !sender || !camera || status !== "idle") return;
    const token = ++epoch.current;
    setStatus("selecting");
    setError("");
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track || track.readyState !== "live" || token !== epoch.current || connection !== peer.current ||
          channel.readyState !== "open" || camera !== sender.track) {
        display.getTracks().forEach(item => item.stop());
        if (token === epoch.current) stop();
        return;
      }
      capture.current = { sender, camera, display, channel };
      track.addEventListener("ended", () => { if (token === epoch.current) stop(); }, { once: true });
      if (!notify(channel, "on")) throw new Error();
      await sender.replaceTrack(track);
      if (token === epoch.current) setStatus("active");
    } catch (reason) {
      if (token !== epoch.current) return;
      stop();
      if (!(reason instanceof DOMException && reason.name === "NotAllowedError")) {
        setError("Der Bildschirm konnte nicht geteilt werden.");
      }
    }
  };
  return { status, error, supported, ready, start, stop };
}
