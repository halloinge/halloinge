import { useCallback, useEffect, useRef, useState } from "react";
import { useVideoCall } from "./context";

export function sendPicture(channel: RTCDataChannel, image: string, question = "", answer = "") {
  if (channel.readyState !== "open" || channel.bufferedAmount > 131072 ||
    !image.startsWith("data:image/jpeg;base64,") || image.length > 42000) return false;
  try {
    channel.send(JSON.stringify({ type: "family-photo.show", image, question, answer }));
    return true;
  } catch { return false; }
}

// Redraw only the visible photo. Neither the original file nor EXIF data,
// private album credentials or the unrevealed quiz answer travel with it.
async function thumbnail(url: string) {
  if (!url.startsWith("blob:")) throw new Error();
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  for (const size of [800, 540, 360, 240]) {
    const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL("image/jpeg", .72);
    if (jpeg.length <= 42000) return jpeg;
  }
  throw new Error();
}

export function useFamilyPhoto() {
  const { captionChannel: channel, callState } = useVideoCall();
  const active = callState.phase === "active" ? callState.callId : null;
  const [available, setAvailable] = useState(false);
  const [notice, setNotice] = useState("");
  const generation = useRef(0);
  const close = useCallback(() => {
    generation.current++;
    try { if (channel?.readyState === "open") channel.send('{"type":"family-photo.close"}'); }
    catch { /* The call already ended. */ }
  }, [channel]);
  useEffect(() => {
    setAvailable(false);
    setNotice("");
    if (!active || !channel) return;
    const probe = () => {
      try { if (channel.readyState === "open") channel.send('{"type":"family-photo.probe"}'); }
      catch { /* A closing peer cannot show a photo. */ }
    };
    const receive = (event: MessageEvent) => {
      if (event.data === '{"type":"family-photo.ready"}') setAvailable(true);
    };
    const clear = () => { generation.current++; setAvailable(false); setNotice(""); };
    channel.addEventListener("message", receive);
    channel.addEventListener("close", clear);
    channel.addEventListener("open", probe);
    probe();
    return () => {
      close();
      channel.removeEventListener("message", receive);
      channel.removeEventListener("open", probe);
      channel.removeEventListener("close", clear);
    };
  }, [active, channel, close]);

  const show = useCallback(async (url: string, question = "", answer = "") => {
    if (!channel || !active || !available) return false;
    const version = ++generation.current;
    try {
      const jpeg = await thumbnail(url);
      if (version !== generation.current) return false;
      if (sendPicture(channel, jpeg, question, answer)) {
        setNotice("Bild im Anruf gezeigt.");
        return true;
      }
    } catch { /* A stale object URL cannot be previewed. */ }
    if (version === generation.current) setNotice("Bild konnte nicht gezeigt werden.");
    return false;
  }, [active, available, channel]);
  return { available, show, notice, close, active };
}
