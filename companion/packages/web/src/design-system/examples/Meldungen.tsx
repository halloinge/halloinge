import { Stack, Actions, Callout, InlineLoading, Tag } from "ui";

export default function Feedback() {
  return (
    <Stack>
      <Actions>
        <Tag type="success">Verbunden</Tag>
        <Tag type="warning">Ausstehend</Tag>
        <Tag type="error">Offline</Tag>
        <InlineLoading description="Geräte werden geladen …" />
      </Actions>
      <Callout title="Einladung verschickt" kind="success">
        Du kannst den Status in der Kontaktliste prüfen.
      </Callout>
      <Callout title="Gerät offline" kind="warning">
        Deine Änderungen werden übertragen, sobald das Gerät wieder online ist.
      </Callout>
    </Stack>
  );
}
