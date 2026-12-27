import { useEffect, useMemo, useState } from "react";
import { type Review } from "@/lib/gallery";
import { addCalendarDays, deviceDateKey } from "@/lib/deviceDate";
import type { DeviceCalendarEntry, DeviceCredential } from "@/lib/devicePairing";
import { loadDeviceMailbox, textPages } from "../MainMenu/familyMailbox";
import { revokeCompanionPhotoUrls, type CompanionDisplayPhoto } from "../MainMenu/companionPhotos";
import { SlideReader, type Slide } from "../MainMenu/SlideReader";

export function DayReview({ day, timeZone, review, entries, credential, onReturn, fallback }: {
  day: string; timeZone: string; review: Review; entries: DeviceCalendarEntry[];
  fallback: React.ReactElement; credential: DeviceCredential; onReturn: () => void;
}) {
  const [media, setMedia] = useState<CompanionDisplayPhoto[]>([]);
  useEffect(() => {
    if (!review.photos && !review.greetings) return;
    const controller = new AbortController();
    let loaded: CompanionDisplayPhoto[] = [];
    // Preview only. A recap must never count as a mailbox acknowledgement.
    void loadDeviceMailbox(credential, controller.signal, [], undefined, [], entry => {
      if (!entry.createdAt || !Number.isFinite(Date.parse(entry.createdAt)) ||
        deviceDateKey(new Date(entry.createdAt), timeZone) !== day) return false;
      return (review.photos && entry.kind === "media" && !!entry.contentType?.startsWith("image/")) ||
        (review.greetings && entry.kind === "text");
    }).then(items => {
      if (controller.signal.aborted) revokeCompanionPhotoUrls(items);
      else { loaded = items; setMedia(items); }
    }).catch(() => { /* Keep locally available appointments. */ });
    return () => { controller.abort(); revokeCompanionPhotoUrls(loaded); };
  }, [credential, day, review, timeZone]);
  const slides = useMemo(() => {
    const result: Slide[] = [];
    if (review.calendar) {
      const tomorrow = addCalendarDays(new Date(day), 1).toISOString().slice(0, 10);
      const format = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone });
      for (const entry of [...entries].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))) {
        if (entry.meetingCancelled) continue;
        const date = new Date(entry.startAt);
        if (!Number.isFinite(date.getTime())) continue;
        const key = entry.allDay ? entry.startAt.slice(0, 10) : deviceDateKey(date, timeZone);
        if (key !== day && key !== tomorrow) continue;
        const label = (key === day ? "Heute" : "Morgen") + (entry.allDay ? "" : " · " + format.format(date) + " Uhr");
        result.push(...textPages(entry.title, 125).map(text => ({ label, text })));
      }
    }
    for (const entry of media) {
      if (entry.text) result.push(...textPages(entry.text, 125).map(text => ({ label: "Gruß von heute", text })));
      else result.push({ label: entry.description || "Foto von heute", image: entry.src });
    }
    return result;
  }, [entries, day, media, review, timeZone]);
  return slides.length ? <SlideReader title="Tagesrückblick" slides={slides} onReturn={onReturn} /> : fallback;
}
