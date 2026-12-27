import { useEffect, useState } from "react";

export function useCompanionScreen(channel: RTCDataChannel | null) {
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    setSharing(false);
    if (!channel) return;
    const ready = () => {
      try { if (channel.readyState === "open") channel.send("companion-screen.ready"); }
      catch { /* Call closed. */ }
    };
    const receive = (event: MessageEvent) => {
      if (event.data === "companion-screen.probe") ready();
      if (event.data === "companion-screen.on") setSharing(true);
      if (event.data === "companion-screen.off") setSharing(false);
    };
    const clear = () => setSharing(false);
    channel.addEventListener("message", receive);
    channel.addEventListener("open", ready);
    channel.addEventListener("close", clear);
    ready();
    return () => {
      channel.removeEventListener("message", receive);
      channel.removeEventListener("open", ready);
      channel.removeEventListener("close", clear);
    };
  }, [channel]);
  return sharing;
}
