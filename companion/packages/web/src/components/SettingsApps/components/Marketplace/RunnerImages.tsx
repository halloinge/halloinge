import { useState } from "react";
import { marketplaceApi, type RunnerImages as Approvals } from "ducks/marketplace";
import {
  Button,
  Callout,
  Disclosure,
  DisclosureTrigger,
  Hint,
  InlineLoading,
  LoadError,
  Modal,
  Stack,
} from "ui";
import styles from "./marketplace.module.scss";

export function imageApproved(approvals: Approvals, image: string) {
  return approvals.staticImages.includes(image) || approvals.images.includes(image);
}

export default function RunnerImages({
  patientId,
  approvals,
  retry,
}: {
  patientId: string;
  approvals?: Approvals;
  retry?: () => void;
}) {
  const [selected, setSelected] = useState<string>();
  const [change, result] = marketplaceApi.useChangeRunnerImageMutation();
  const canRevoke =
    !!selected &&
    approvals?.images.includes(selected) &&
    !approvals.staticImages.includes(selected);

  async function revoke() {
    if (!canRevoke || result.isLoading) return;
    const response = await change({ patientId, action: "revoke", image: selected });
    if ("data" in response && response.data?.ready) setSelected(undefined);
  }

  return (
    <Stack as="section">
      <h2>Docker-Freigaben</h2>
      <Hint>
        Diese Freigaben gelten für alle Gruppen auf dem Server. Sie bleiben beim Entfernen einer App
        erhalten. Neue Images kannst du beim Prüfen eines GitHub-Releases freigeben.
      </Hint>
      {retry ? (
        <LoadError onReload={retry} retryLabel="Erneut versuchen">
          Die Freigaben konnten nicht geladen werden. Prüfe den Runner und deine Rechte.
        </LoadError>
      ) : !approvals ? (
        <InlineLoading description="Freigaben werden geladen…" />
      ) : !approvals.images.length && !approvals.staticImages.length ? (
        <p>Es ist noch kein Docker-Image freigegeben.</p>
      ) : (
        <Disclosure className={styles.builtins}>
          <DisclosureTrigger>
            Freigegebene Images ({approvals.images.length + approvals.staticImages.length})
          </DisclosureTrigger>
          {[...approvals.images, ...approvals.staticImages].map((image) => (
            <div className={styles.imageRow} key={image}>
              <code className={styles.hash}>{image}</code>
              {approvals.staticImages.includes(image) ? (
                <span className={styles.muted}>In der Runner-Konfiguration festgelegt</span>
              ) : (
                <Button
                  small
                  kind="danger--secondary"
                  aria-haspopup="dialog"
                  onClick={() => {
                    result.reset();
                    setSelected(image);
                  }}
                >
                  Widerrufen
                </Button>
              )}
            </div>
          ))}
        </Disclosure>
      )}
      {selected && (
        <Modal
          open
          danger
          modalHeading="Docker-Freigabe widerrufen?"
          onRequestClose={() => {
            if (!result.isLoading) setSelected(undefined);
          }}
          secondaryButtonText="Abbrechen"
          secondaryButtonDisabled={result.isLoading}
          primaryButtonText={result.isLoading ? "Bitte warten…" : "Serverweit widerrufen"}
          primaryButtonDisabled={result.isLoading || !canRevoke}
          onRequestSubmit={() => void revoke()}
        >
          <Stack>
            <p>
              Alle Apps auf diesem Server, die dieses Image verwenden, verlieren den Zugriff auf ihr
              Backend. Gespeicherte Daten bleiben erhalten.
            </p>
            <code className={styles.hash}>{selected}</code>
            {!canRevoke ? (
              <Callout kind="error">
                Die Freigabe ist nicht mehr verfügbar. Bitte prüfe die Liste erneut.
              </Callout>
            ) : (
              result.isError && (
                <Callout kind="error">
                  Widerruf fehlgeschlagen. Prüfe den Stand der Freigaben und deine Rechte.
                </Callout>
              )
            )}
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
