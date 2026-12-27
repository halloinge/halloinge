import { useState } from "react";
import { DateTimeField, Panel, Stack } from "ui";

export default function Appointment() {
  const [date, setDate] = useState(new Date(2026, 8, 24));
  const [time, setTime] = useState("14:30");

  return (
    <Stack>
      <DateTimeField type="date" label="Datum" value={date} onChange={setDate} />
      <DateTimeField type="time" label="Uhrzeit" value={time} onChange={setTime} />
      <Panel role="status">
        <strong>Familienbesuch</strong>
        {date.toLocaleDateString("de-DE", { dateStyle: "long" })} um {time} Uhr
      </Panel>
    </Stack>
  );
}
