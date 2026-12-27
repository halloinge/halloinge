import { useState } from "react";
import { Stack, Button, SettingsConflict, TextInput } from "ui";

export default function Conflict() {
  const [remote, setRemote] = useState(false);
  const [value, setValue] = useState("Praxis am Stadtpark");
  return (
    <Stack>
      <TextInput
        labelText="Praxisname"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      {remote ? (
        <SettingsConflict
          onReload={() => {
            setValue("Praxis am See");
            setRemote(false);
          }}
        />
      ) : (
        <Button kind="secondary" onClick={() => setRemote(true)}>
          Änderung auf zweitem Gerät simulieren
        </Button>
      )}
    </Stack>
  );
}
