import { Stack, Checkbox, InputGroup, RadioButton, Select, SelectItem } from "ui";

export default function Choices() {
  return (
    <Stack>
      <Select labelText="Sprache" defaultValue="de">
        <SelectItem value="de" text="Deutsch" />
        <SelectItem value="en" text="Englisch" />
      </Select>
      <InputGroup labelText="Anrede am Gerät">
        <RadioButton name="address" labelText="Sie" value="formal" defaultChecked />
        <RadioButton name="address" labelText="Du" value="informal" />
      </InputGroup>
      <Checkbox labelText="Animationen reduzieren" />
    </Stack>
  );
}
