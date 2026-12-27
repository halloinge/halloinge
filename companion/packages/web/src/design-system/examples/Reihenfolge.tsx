import { useState } from "react";
import { Button, Hint, Panel, ReorderActions, Stack } from "ui";

const stations = ["Klassik", "Jazz", "Nachrichten"];

export default function StationOrder() {
  const [items, setItems] = useState(stations);

  function move(index: number, direction: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + direction, 0, item);
    setItems(next);
  }

  return (
    <Stack>
      <Hint>Mindestens ein Sender bleibt in der Liste.</Hint>
      {items.map((name, index) => (
        <Panel key={name} as="article" className="flex flex-wrap items-center justify-between">
          <strong>{name}</strong>
          <ReorderActions
            name={name}
            index={index}
            count={items.length}
            onMove={(direction) => move(index, direction)}
            onRemove={
              items.length > 1 ? () => setItems(items.filter((item) => item !== name)) : undefined
            }
          />
        </Panel>
      ))}
      <Button kind="secondary" onClick={() => setItems(stations)}>
        Beispiel zurücksetzen
      </Button>
    </Stack>
  );
}
