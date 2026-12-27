import { useState } from "react";
import { AccessibleButton, StandardFlow, useReadingPages } from "@/components/DeviceUI";

const events = [
  "08:00 · Frühstück", "09:15 · Zeitung lesen", "10:00 · Spaziergang",
  "11:30 · Blumen gießen", "12:15 · Mittagessen", "14:00 · Besuch von Anja",
  "15:30 · Kaffee im Garten", "16:30 · Musik hören", "17:15 · Paul anrufen",
  "18:30 · Abendessen", "19:30 · Vorlesen", "20:15 · Filmabend",
];

function Day({ close }: { close: () => void }) {
  const pages = useReadingPages<HTMLOListElement>("heute");
  return (
    <StandardFlow
      onReturn={close}
      description="Mein Tag"
      position={`Seite ${pages.page} von ${pages.total}`}
      atStart={!pages.previous}
      atEnd={!pages.next}
      onPrevious={() => pages.previous?.()}
      onNext={() => pages.next?.()}
      navigationLabel="Im Tagesplan blättern"
    >
      <ol ref={pages.ref} className="min-h-0 list-none overflow-y-auto text-2xl">
        {events.map((event) => (
          <li key={event} className="px-5 py-4">{event}</li>
        ))}
      </ol>
    </StandardFlow>
  );
}

export default function DailyPlan() {
  const [open, setOpen] = useState(true);
  return open ? (
    <Day close={() => setOpen(false)} />
  ) : (
    <AccessibleButton role="enter" onClick={() => setOpen(true)}>
      Tagesplan öffnen
    </AccessibleButton>
  );
}
