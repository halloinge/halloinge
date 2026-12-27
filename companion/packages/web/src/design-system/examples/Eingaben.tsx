import { Stack, TextInput, TextArea, NumberInput } from "ui";

export default function Fields() {
  return (
    <Stack>
      <TextInput
        labelText="Gerätename"
        defaultValue="Wohnzimmer"
        helperText="Der Name erscheint in deiner Geräteliste."
      />
      <NumberInput
        labelText="Erinnerung vor dem Termin"
        min={0}
        defaultValue={15}
        addonAfter="Minuten"
      />
      <TextArea labelText="Notiz" placeholder="Was möchtest du festhalten?" rows={2} />
    </Stack>
  );
}
