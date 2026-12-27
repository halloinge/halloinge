import { useEffect, useState } from "react";
import { AccessibleButton } from "@/components/DeviceUI";
import type { DeviceCredential, DeviceHomeScreenSettings, DeviceHomeScreenText } from "@/lib/devicePairing";
import { loadDeviceMailbox } from "../MainMenu/familyMailbox";
import { revokeCompanionPhotoUrls, type CompanionDisplayPhoto } from "../MainMenu/companionPhotos";
import styles from "./idleScreen.module.scss";

export default function AlbumCard({ item, credential, texts, onOpen }: {
  item: NonNullable<DeviceHomeScreenSettings["albumItem"]>;
  credential: DeviceCredential | null;
  texts: readonly DeviceHomeScreenText[];
  onOpen: () => void;
}) {
  const [media, setMedia] = useState<CompanionDisplayPhoto | null>(null);
  const [status, setStatus] = useState("Beitrag wird geladen …");
  const text = item.kind === "text" ? texts.find((entry) => entry.id.toLowerCase() === item.id)?.text : null;
  useEffect(() => {
    const controller = new AbortController();
    let loaded: CompanionDisplayPhoto[] = [];
    setMedia(null);
    setStatus("Beitrag wird geladen …");
    if (item.kind === "text") return () => controller.abort();
    const load = async () => {
      try {
        loaded = credential
          ? await loadDeviceMailbox(credential, controller.signal, [], { id: item.id, kind: item.kind })
          : [];
        if (controller.signal.aborted) { revokeCompanionPhotoUrls(loaded); return; }
        setMedia(loaded[0] || null);
        setStatus("Beitrag derzeit nicht verfügbar.");
      } catch {
        if (!controller.signal.aborted) setStatus("Beitrag derzeit nicht verfügbar.");
      }
    };
    void load();
    return () => { controller.abort(); revokeCompanionPhotoUrls(loaded); };
  }, [item.id, item.kind, credential]);

  return (
    <article className={`${styles.focusCard} ${styles.albumCard}`}>
      <AccessibleButton onClick={onOpen} aria-label="Fotoalbum öffnen">
        <span className={styles.albumContent}>
          {text ? <span className={styles.albumText}>{text}</span>
            : media?.contentType.startsWith("image/") ? <img src={media.src} alt={media.alt} />
            : media?.contentType.startsWith("video/") ? <video src={media.src} muted playsInline preload="metadata" aria-label={media.alt} />
            : <span>{media?.contentType.startsWith("audio/") ? "Sprachnachricht" : item.kind === "text" ? "Beitrag derzeit nicht verfügbar." : status}</span>}
          {media?.description ? <span className={styles.albumDescription}>{media.description}</span> : null}
          <span>Fotoalbum öffnen</span>
        </span>
      </AccessibleButton>
    </article>
  );
}
