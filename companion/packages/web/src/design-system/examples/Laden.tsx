import { useState } from "react";
import { Button, InlineLoading, LoadError, PageLoading, Panel, Stack } from "ui";

export default function LoadingStates() {
  const [state, setState] = useState<"opening" | "ready" | "refresh" | "error">("opening");

  if (state === "opening") {
    return (
      <Stack>
        <PageLoading description="Geräte werden geladen …" />
        <Button onClick={() => setState("ready")}>Laden abschließen</Button>
      </Stack>
    );
  }
  return (
    <Stack>
      <Panel>
        <strong>Wohnzimmer</strong>
        <span>Letzter Abruf um 10:15 Uhr</span>
      </Panel>
      {state === "refresh" ? (
        <>
          <InlineLoading description="Stand wird aktualisiert …" />
          <Button kind="secondary" onClick={() => setState("error")}>Fehler simulieren</Button>
        </>
      ) : state === "error" ? (
        <LoadError onReload={() => setState("ready")}>Aktualisierung fehlgeschlagen.</LoadError>
      ) : (
        <Button onClick={() => setState("refresh")}>Stand aktualisieren</Button>
      )}
    </Stack>
  );
}
