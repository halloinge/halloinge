import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Actions, Button, Callout, FilePicker, Panel, Pressable, Select, SelectItem, TextInput } from "ui";
import { MAIN_MENU_APP_LABELS, DEFAULT_ENABLED_MAIN_MENU_APP_IDS } from "../../builtins.generated";
import styles from "./photoButtons.module.scss";

type Target = { id: string; name: string; image?: string };
type PhotoButton = { uid?: string; name: string; image?: string; action: "photos" | "tv-guide" | "call" | "radio" | "spotify" | "app" | "book"; target?: string };

async function squarePhoto(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024) throw new Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const context = canvas.getContext("2d");
  try {
    if (!context) throw new Error();
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 320, 320);
    const image = canvas.toDataURL("image/jpeg", 0.85);
    if (image.length > 200000) throw new Error();
    return image;
  } finally { bitmap.close(); }
}

export default function PhotoButtons({ buttons, contacts, stations, cards, albums = [], live = [], books = [], playlists = [], apps, onChange }: {
  cards?: boolean;
  albums?: { id: string; title: string }[];
  live?: string[];
  books?: { id: string; title: string }[];
  playlists?: { playlistId: string; name: string }[];
  apps?: { appId: string; enabled: boolean }[];
  buttons: PhotoButton[];
  contacts: Target[];
  stations: Target[];
  onChange: (items: PhotoButton[]) => void;
}) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const kind = cards ? "Karte" : "Taste";
  const prefix = cards ? "nfc-" : "photo-";
  const cardApps = ["weather", "music-making", "painting", "sudoku", "word-guess", "clock"] as const;
  const targets = [
    { action: "photos", label: "Fotoalbum öffnen" },
    ...albums.map(item => ({ action: "photos" as const, label: "Album · " + item.title, target: item.id })),
    ...(!cards ? live.filter(id => id === "ard" || id === "zdf").map(id => ({
      action: "tv-guide" as const, label: id === "ard" ? "Das Erste live" : "ZDF live", target: id,
    })) : []),
    ...contacts.map(person => ({ action: "call" as const, label: person.name + " anrufen", target: person.id })),
    ...stations.map(station => ({ action: "radio" as const, label: station.name + " hören", target: station.id })),
    ...(cards ? books.map(book => ({ action: "book" as const, label: "Hörbuch · " + book.title, target: book.id })) : []),
    ...(cards ? playlists.map(item => ({ action: "spotify" as const, label: item.name + " abspielen", target: item.playlistId })) : []),
    ...(cards ? cardApps.filter(id => apps?.find(app => app.appId === id)?.enabled ?? DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(id))
      .map(id => ({ action: "app" as const, label: MAIN_MENU_APP_LABELS[id] + " öffnen", target: id })) : []),
  ] as const;
  const actionId = (button: Pick<PhotoButton, "action" | "target">) => button.action + ":" + (button.target ?? "");
  const label = (button: PhotoButton) => targets.find(item => actionId(item) === actionId(button))?.label;
  const change = (index: number, patch: Partial<PhotoButton>) => {
    onChange(buttons.map((button, pos) => pos === index ? { ...button, ...patch } : button));
    setNotice("");
  };
  const upload = async (index: number, file: File) => {
    setBusy(true);
    try {
      change(index, { image: await squarePhoto(file) });
    } catch { setNotice("Dieses Bild konnte nicht geladen werden. Wähle ein JPEG, PNG oder WebP bis 12 MB."); }
    finally { setBusy(false); }
  };
  function print() {
    document.body.dataset.printCards = cards ? "cards" : "buttons";
    try { window.print(); } finally { delete document.body.dataset.printCards; }
  }
  function picture(button: PhotoButton, index: number) {
    return <>
      {button.image && <img alt="" src={button.image} />}
      <strong>{index + 1} · {button.name}</strong>
    </>;
  }
  return (
    <Panel as="section" className={styles.editor}>
      <h3>{cards ? "Hallo Inge Cards" : "Fototasten"}</h3>
      {cards ? <p>Bis zu acht NFC-Karten oder Aufkleber mit fester Kennung (UID) für den USB-Leser ACR122U am Linux-Gerät.
        Trage die UID vom Aufdruck oder aus einer NFC-Lese-App ein. Die Aktion startet beim Auflegen und endet beim Abnehmen.
        Klingelt ein Kontakt, kannst du mit seiner eigenen Anrufkarte abnehmen. Andere Karten nehmen den Anruf nicht an.
        Aktiviere die passende App im Menü.</p> : <p>Bis zu vier Tasten stehen vorne im Hauptmenü. Externe Tasten können dort die Ziffern 1 bis 4 senden. Aktiviere die passende App im Menü.</p>}
      {buttons.map((button, index) => (
        <fieldset key={index} disabled={busy}>
          <legend>{kind} {index + 1}</legend>
          {cards && <>
            <TextInput id={"nfc-uid-" + index} value={button.uid ?? ""} labelText="Kartenkennung (UID)"
              required pattern="(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{16}|[A-F0-9]{20})" maxLength={29}
              onChange={event => change(index, { uid: event.currentTarget.value.replace(/[:\s-]/g, "").toUpperCase() })} />
            {button.uid && buttons.some((item, pos) => pos !== index && item.uid === button.uid) &&
              <Callout>Diese Kennung ist bereits vergeben. Verwende eine andere Karte.</Callout>}
          </>}
          <TextInput id={prefix + "name-" + index} value={button.name} labelText="Beschriftung"
            required pattern=".*\S.*" maxLength={28} onChange={event => change(index, { name: event.currentTarget.value })} />
          <Select id={prefix + "action-" + index} value={actionId(button)} labelText="Aktion"
            onChange={event => {
              const item = targets.find(target => actionId(target) === event.currentTarget.value);
              if (item) change(index, { action: item.action, target: "target" in item ? item.target : undefined });
            }}>
            {!label(button) && <SelectItem value={actionId(button)} text="Ziel nicht mehr verfügbar" />}
            {targets.map(target => <SelectItem key={actionId(target)} value={actionId(target)} text={target.label} />)}
          </Select>
          <Actions>
            <FilePicker label={"Foto für " + kind + " " + (index + 1)} accept="image/jpeg,image/png,image/webp"
              onSelect={file => void upload(index, file)}>Foto wählen</FilePicker>
            {button.image && <Button type="button" kind="secondary" onClick={() => change(index, { image: undefined })}>Foto entfernen</Button>}
            {(cards || index === buttons.length - 1) && <Button type="button" kind="danger" onClick={() => { onChange(buttons.filter((_, pos) => pos !== index)); setNotice(""); }}>{kind} entfernen</Button>}
          </Actions>
        </fieldset>
      ))}
      <Actions>
        {buttons.length < (cards ? 8 : 4) && <Button type="button" disabled={busy} onClick={() => onChange([...buttons, { name: "Fotos", action: "photos" }])}>{cards ? "Karte" : "Fototaste"} hinzufügen</Button>}
        {!!buttons.length && <Button type="button" kind="secondary" disabled={busy} onClick={print}>{cards ? "Karten" : "Tastenbilder"} drucken</Button>}
      </Actions>
      {buttons.length > 0 && <>
        <p>Probiere die Belegung aus. Die Vorschau löst keine Aktion am Gerät aus.</p>
        <div className={styles.preview}>
          {buttons.map((button, index) => (
            <Pressable key={index} onClick={() => setNotice(kind + " " + (index + 1) + " · " + (label(button) ?? "Ziel nicht mehr verfügbar"))}>
              {picture(button, index)}
            </Pressable>
          ))}
        </div>
        {createPortal(<div aria-hidden data-template={cards ? "cards" : "buttons"} className={styles.print}>
          {buttons.map((button, index) => <div key={index}>{picture(button, index)}</div>)}
        </div>, document.body)}
      </>}
      {notice && <Callout>{notice}</Callout>}
    </Panel>
  );
}
