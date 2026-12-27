import { useEffect, useState } from "react";
import { CallButton } from "ui/CallButton";
import { readFamilyPhoto, type FamilyPhoto } from "./familyPhoto";
import styles from "./styles.module.scss";

export default function FamilyPhotoView({ channel }: { channel: RTCDataChannel }) {
  const [photo, setPhoto] = useState<FamilyPhoto | null>(null);
  useEffect(() => {
    setPhoto(null);
    const clear = () => setPhoto(null);
    const ready = () => {
      try { if (channel.readyState === "open") channel.send('{"type":"family-photo.ready"}'); }
      catch { /* The call has closed. */ }
    };
    const receive = (event: MessageEvent) => {
      if (event.data === '{"type":"family-photo.probe"}') return ready();
      if (event.data === '{"type":"family-photo.close"}') return clear();
      const next = readFamilyPhoto(event.data);
      if (next) setPhoto(next);
    };
    channel.addEventListener("open", ready);
    channel.addEventListener("message", receive);
    channel.addEventListener("close", clear);
    ready();
    return () => {
      channel.removeEventListener("open", ready);
      channel.removeEventListener("message", receive);
      channel.removeEventListener("close", clear);
    };
  }, [channel]);
  if (!photo) return null;
  return <section className={styles.familyPhoto} aria-label="Geteiltes Foto" data-sentry-block="">
    <img src={photo.image} alt="Familienfoto vom Gerät" />
    {photo.question && <div aria-live="polite">
      <strong>{photo.question}</strong>
      {photo.answer && <p>Auflösung · {photo.answer}</p>}
    </div>}
    <CallButton type="button" intent="tool" onClick={() => setPhoto(null)}>Bild schließen</CallButton>
  </section>;
}
