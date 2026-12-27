import { useState } from "react";
import { Actions, Anchor, Button, Checkbox, Disclosure, DisclosureTrigger, Hint } from "ui";
import type { DataPackage } from "./package";

// SDK 1 previews only use declarative catalog data. Never load release scripts here.
export function CatalogSample({ pkg }: { pkg: DataPackage }) {
  // Only the companion view allows checking off items.
  const view = pkg.companion;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const id = pkg.manifest.id.replace(/^[^.]+\./, "private.");
  const template = { ...pkg, manifest: { ...pkg.manifest, id, version: "1.0.0" } };
  return <Disclosure onToggle={event => setOpen(event.currentTarget.open)}>
    <DisclosureTrigger>Ausprobieren und Vorlage laden</DisclosureTrigger>
    {open && <>
    <Hint>Diese Vorschau der Companion App bleibt in deinem Browser.</Hint>
    {view.type === "cards" ? <>
      <p aria-live="polite">
        <strong>{view.cards[index]?.title}</strong> {view.cards[index]?.body}
      </p>
      <Actions>
        <Button type="button" disabled={!index} onClick={() => setIndex(index - 1)}>Zurück</Button>
        <Button type="button" disabled={index + 1 >= view.cards.length} onClick={() => setIndex(index + 1)}>Weiter</Button>
      </Actions>
    </> : <>
      {view.quickAdd.map((item, n) => <Checkbox key={item}
        id={id + n} checked={selected.includes(item)} labelText={item}
        onChange={() => setSelected(previous => previous.includes(item)
          ? previous.filter(entry => entry !== item) : [...previous, item])} />)}
      <p aria-live="polite">{selected.length} von {view.quickAdd.length} erledigt</p>
    </>}
    <Anchor download={id + ".omat"}
      href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(template, null, 2))}>
      Vorlage für „{pkg.manifest.name}“ herunterladen
    </Anchor>
    <p>Ändere die Texte in beiden Ansichten der Datei und wähle sie unter „Privates App-Paket“ aus.</p>
    </>}
  </Disclosure>;
}
