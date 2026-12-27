import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, NativeSelect, TextInput, Disclosure, DisclosureTrigger } from "ui";

const hair = { braun: "#613626", schwarz: "#262331", blond: "#f8d573", grau: "#b9bbc6", rot: "#bd5030", glatze: "" };
const skin = { hell: "#f9c9a0", mittel: "#c78458", dunkel: "#70402d" };
const shirts = { blau: "#23498e", rot: "#b52643", grün: "#256950", lila: "#714397", gelb: "#dc9620" };
type Portrait = { hair: keyof typeof hair; skin: keyof typeof skin; shirt: keyof typeof shirts; glasses: boolean; curls: boolean };
const initial: Portrait = { hair: "braun", skin: "mittel", shirt: "blau", glasses: false, curls: false };

function describe(input: string): Portrait {
  const words = input.toLowerCase();
  const match = <T extends string>(choices: Record<T, string>, fallback: T) =>
    (Object.keys(choices) as T[]).find(key => words.includes(key)) || fallback;
  return { hair: match(hair, "braun"), skin: match(skin, "mittel"),
    shirt: match(shirts, "blau"), glasses: words.includes("brille") && !/ohne (eine )?brille/.test(words),
    curls: words.includes("lock") };
}

function draw(context: CanvasRenderingContext2D, options: Portrait) {
  const circle = (x: number, y: number, r: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, 2 * Math.PI);
    context.fill();
  };
  context.fillStyle = "#e3f2ef";
  context.fillRect(0, 0, 256, 256);
  circle(128, 290, 98, shirts[options.shirt]);
  const face = skin[options.skin];
  circle(128, 191, 29, face);
  for (const x of [57, 199]) circle(x, 132, 15, face);
  circle(128, 121, 76, face);
  const color = hair[options.hair];
  if (color) {
    for (let i = 0; i <= 12; i++) {
      const angle = Math.PI * (1 + i / 12);
      circle(128 + 66 * Math.cos(angle), 101 + 56 * Math.sin(angle), options.curls ? 20 + 6 * (i % 2) : 18, color);
    }
    circle(104, 61, 29, color);
    circle(139, 54, 29, color);
  }
  context.strokeStyle = "#282639";
  context.lineWidth = 5;
  context.lineCap = "round";
  for (const x of [100, 156]) {
    circle(x, 122, 6, "#282639");
    circle(x + 2, 120, 1.8, "white");
    if (options.glasses) {
      context.beginPath(); context.arc(x, 123, 22, 0, Math.PI * 2); context.stroke();
    }
  }
  if (options.glasses) {
    context.beginPath(); context.moveTo(122, 123); context.lineTo(134, 123); context.stroke();
  }
  context.beginPath(); context.arc(128, 145, 24, .24 * Math.PI, .76 * Math.PI); context.stroke();
}

export default function AvatarEditor({ id, save }: { id: string; save: (image: string) => void }) {
  const [options, change] = useState(initial);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (context) draw(context, options);
  }, [options]);
  return <Disclosure data-sentry-block="">
    <DisclosureTrigger>Avatar gestalten</DisclosureTrigger>
    <p>Beschreibe Haare, Brille und Shirt mit Stichworten oder wähle die Merkmale selbst aus. Die Vorschau entsteht hier auf dem Gerät.</p>
    <TextInput id={"portrait-" + id} labelText="Zum Beispiel blonde Locken, Brille, grünes Shirt"
      maxLength={100} autoComplete="off" onChange={event => change(describe(event.target.value))} />
    <canvas aria-label="Vorschau des Avatars" ref={canvas} width={256} height={256} style={{ width: "9rem", borderRadius: "50%" }} />
    {([["hair", "Haare", hair], ["skin", "Hautton", skin], ["shirt", "Shirt", shirts]] as const).map(([field, label, colors]) =>
      <label key={field}>{label}
        <NativeSelect value={options[field]} onChange={event => change({ ...options, [field]: event.target.value })}>
          {Object.keys(colors).map(value => <option key={value} value={value}>{value}</option>)}
        </NativeSelect>
      </label>)}
    <Checkbox id={"glasses-" + id} labelText="Brille" checked={options.glasses}
      onChange={event => change({ ...options, glasses: event.target.checked })} />
    <Checkbox id={"curls-" + id} labelText="Locken" checked={options.curls}
      onChange={event => change({ ...options, curls: event.target.checked })} />
    <Button type="button" kind="secondary" onClick={() => {
      if (canvas.current) save(canvas.current.toDataURL("image/png"));
    }}>Als Kontaktbild übernehmen</Button>
  </Disclosure>;
}
