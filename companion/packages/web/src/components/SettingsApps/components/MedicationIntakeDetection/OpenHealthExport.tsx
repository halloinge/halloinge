import React from "react";
import useAccount from "helpers/useAccount";
import { buildCompanionBackendUrl } from "helpers/backendBaseUrl";
import { Button, Callout, Modal } from "ui";

export default function OpenHealthExport({
  patient,
  event,
}: {
  patient: string;
  event: string;
}) {
  const { openHealthPreview, token } = useAccount();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  if (!openHealthPreview) return null;
  const download = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    const base = buildCompanionBackendUrl(
      "fhir/R4/Patient/" + encodeURIComponent(patient) + "/openhealth/",
    );
    const headers = {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    };
    const request = async (path: string, method: string) => {
      const response = await fetch(base + path, {
        method,
        headers,
        cache: "no-store",
        redirect: "error",
        body: method === "POST" ? JSON.stringify({ confirm: true }) : undefined,
      });
      if (!response.ok) throw new Error("Export failed");
      return response;
    };
    try {
      await request("permission", "POST");
      let file: Blob;
      try {
        file = await (
          await request("Observation/" + encodeURIComponent(event), "GET")
        ).blob();
      } finally {
        await request("permission", "DELETE");
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "openhealth-fhir.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        kind="secondary"
        type="button"
        onClick={() => {
          setOpen(true);
          setError(false);
        }}
      >
        OpenHealth · FHIR-Testexport
      </Button>
      <Modal
        open={open}
        modalHeading="FHIR-Testdatei erstellen?"
        kindMobile="bottomsheet"
        primaryButtonText="Datei speichern"
        secondaryButtonText="Abbrechen"
        primaryButtonDisabled={busy}
        secondaryButtonDisabled={busy}
        onRequestClose={() => {
          if (!busy) setOpen(false);
        }}
        onRequestSubmit={download}
      >
        <p>
          Nur für synthetische Testdaten. Die Datei enthält Name, Geburtsdatum,
          Kennungen, Datum und Ergebnis dieser Erkennung.
        </p>
        <p>
          Die Datei bleibt auf diesem Gerät. Die App beendet die Freigabe nach
          dem Export. Sie läuft spätestens nach 15 Minuten ab.
        </p>
        {error && (
          <Callout kind="error">
            Export fehlgeschlagen. Prüfe Vorname, Nachname und Geburtsdatum oder
            versuche es erneut.
          </Callout>
        )}
      </Modal>
    </>
  );
}
