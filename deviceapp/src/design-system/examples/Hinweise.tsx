import { InlineLoading, Callout } from "@/components/DeviceUI";

export default function Setup() {
  return (
    <>
      <InlineLoading description="Netzwerke werden gesucht …" />
      <Callout>Wähle ein Netzwerk aus der Liste.</Callout>
      <Callout kind="warning">
        Verbindung fehlgeschlagen. Prüfe das Passwort und versuche es erneut.
      </Callout>
    </>
  );
}
