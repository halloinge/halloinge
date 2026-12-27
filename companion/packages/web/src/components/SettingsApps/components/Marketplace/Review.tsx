import { useRef, useState } from "react";
import { devicesApi } from "ducks/devices";
import { marketplaceApi, type AppChange, type Installation, type RunnerImages } from "ducks/marketplace";
import {
  Actions,
  Button,
  Callout,
  Checkbox,
  Disclosure,
  DisclosureTrigger,
  Hint,
  InlineLoading,
  Modal,
  Stack,
} from "ui";
import { addedPermissions, validPackage, type AppPackage, type GitHubReference } from "./package";
import { imageApproved } from "./RunnerImages";
import styles from "./marketplace.module.scss";

export type ReviewRequest = {
  mode: "install" | "access" | "disable" | "enable" | "remove" | "image";
  pkg: AppPackage;
  source: Installation["source"];
  previous?: Installation;
  github?: GitHubReference;
  backendAvailable?: boolean;
};

type Device = { id: string; kind: string; name?: string; meta?: { name?: string } };

export function sourceLabel(source: Installation["source"], pkg: AppPackage) {
  if (source === "github") return "Community · GitHub";
  if (source !== "catalog") return "Privat importiert";
  return pkg.manifest.id.startsWith("official.") ? "Offiziell" : "Community";
}

function Permissions({ pkg, previous }: { pkg: AppPackage; previous?: Installation }) {
  const manifest = pkg.manifest;
  if (manifest.sdkVersion === 2) {
    const prior = previous?.package.manifest;
    const before = prior?.sdkVersion === 2 ? prior : undefined;
    return (
      <section className={styles.permissions}>
        <strong>Berechtigungen</strong>
        <p>Die App führt eigenen Code in einem isolierten Fenster aus. Sie erhält keine Hallo Inge-Zugangsdaten.</p>
        <ul>
          {(["device", "companion"] as const).map((surface) => {
            const allowed = manifest.permissions[surface].includes("backend.invoke");
            const changed = before && allowed !== before.permissions[surface].includes("backend.invoke");
            return (
              <li key={surface}>
                <strong>{surface === "device" ? "Das Gerät" : "Die Companion App"}</strong>
                {changed && <strong> (geändert)</strong>}
                {allowed
                  ? " darf Eingaben an den App-Container senden und Ergebnisse lesen."
                  : " hat keinen Backend-Zugriff."}
              </li>
            );
          })}
        </ul>
        {manifest.backend && (
          <>
            <p>Der Container kann Eingaben verarbeiten und App-Daten für diese Installation speichern.</p>
            <p>
              <strong>
                {before && before.backend?.image !== manifest.backend.image
                  ? "Geändertes Docker-Image"
                  : "Docker-Image"}
              </strong>
            </p>
            <code className={styles.hash}>{manifest.backend.image}</code>
          </>
        )}
      </section>
    );
  }
  return (
    <section className={styles.permissions}>
      <strong>Berechtigungen</strong>
      {pkg.device.type === "checklist" ? (
        <ul>
          <li>Freigegebene Geräte dürfen diese Liste lesen und Einträge hinzufügen.</li>
          <li>
            In der Companion App können berechtigte Personen die Liste lesen, ergänzen und Einträge abhaken.
          </li>
        </ul>
      ) : (
        <p>Zeigt nur die enthaltenen Textkarten. Kein Zugriff auf persönliche Daten.</p>
      )}
      <p>Kein Zugriff auf andere Apps oder externe Dienste.</p>
    </section>
  );
}

function Preview({ title, view }: { title: string; view: AppPackage["device"] }) {
  if (view.type === "iframe") return null;
  return (
    <Disclosure>
      <DisclosureTrigger>{title}</DisclosureTrigger>
      {view.type === "cards" ? (
        <ol>
          {view.cards.map((card, i) => (
            <li key={i}>
              <strong>
                <bdi>{card.title}</bdi>
              </strong>{" "}
              · <bdi>{card.body}</bdi>
            </li>
          ))}
        </ol>
      ) : view.quickAdd.length ? (
        <ul>
          {view.quickAdd.map((item) => (
            <li key={item}>
              <bdi>{item}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p>Keine vorgegebenen Einträge</p>
      )}
    </Disclosure>
  );
}

const labels = {
  install: "Installieren",
  image: "Image serverweit freigeben",
  access: "Zugriff speichern",
  disable: "Deaktivieren",
  enable: "Aktivieren",
  remove: "Entfernen",
};

export default function Review({
  review,
  canManageImages,
  approvals,
  patientId,
  patientName,
  current,
  onClose,
}: {
  review: ReviewRequest;
  canManageImages?: boolean;
  approvals?: RunnerImages;
  patientId: string;
  patientName: string;
  current?: Installation;
  onClose: () => void;
}) {
  const { mode, pkg, source, previous, github } = review;
  const [verified, setVerified] = useState(false);
  const firstInstall = mode === "install" && source === "github" && !previous;
  const [approve, approval] = marketplaceApi.useChangeRunnerImageMutation();
  const approvalPanel = useRef<HTMLElement>(null);
  const image = pkg.manifest.sdkVersion === 2 ? pkg.manifest.backend?.image : undefined;
  // A fresh server list takes precedence if another operator revoked the grant.
  const available =
    image && approvals
      ? imageApproved(approvals, image)
      : mode === "enable" || review.backendAvailable || approval.data?.ready;
  const runnerBlocked =
    !!image && !available && (mode === "install" || mode === "enable" || mode === "image");
  const canApprove = runnerBlocked && canManageImages && source === "github" && !!github;
  const [deviceIds, setDeviceIds] = useState(previous?.deviceIds ?? []);
  const [manage, result] = marketplaceApi.useManageInstallationMutation();
  const [error, setError] = useState("");
  const editDevices = mode === "install" || mode === "access" || mode === "enable";
  const devices = devicesApi.useSearchDevicesQuery(
    { patient: patientId },
    {
      skip: !editDevices,
      refetchOnMountOrArgChange: true,
    }
  );
  const targets: Device[] = (devices.currentData ?? []).filter(
    (device: Device) => device.kind === "avatarmediki"
  );
  const selected = targets.filter((device) => deviceIds.includes(device.id)).map((device) => device.id);
  const stale =
    current?.installationId !== previous?.installationId ||
    current?.package.manifest.version !== previous?.package.manifest.version ||
    current?.github?.digest !== previous?.github?.digest ||
    current?.enabled !== previous?.enabled ||
    current?.deviceIds.join(",") !== previous?.deviceIds.join(",");
  const busy = result.isLoading || approval.isLoading;
  const approveDisabled = busy || stale || !verified || !canApprove;
  const disabled =
    mode === "image"
      ? approveDisabled
      : busy ||
        stale ||
        (firstInstall && !verified) ||
        runnerBlocked ||
        (editDevices &&
          (devices.isError || devices.isFetching || !devices.currentData || selected.length > 100));
  const updating = mode === "install" && previous;
  const added = updating ? addedPermissions(pkg.manifest, updating.package.manifest) : [];
  const removing = mode === "remove";

  async function approveImage() {
    if (approveDisabled || !image || !github) return;
    setError("");
    try {
      const { ready } = await approve({ patientId, action: "approve", image, github }).unwrap();
      if (ready && mode === "image") onClose();
    } catch (reason) {
      const status = (reason as { status?: number }).status;
      setError(
        status === 403
          ? "Nur die Serververwaltung kann Docker-Images freigeben."
          : [400, 404, 409].includes(status)
            ? "Freigabe abgelehnt. Prüfe das signierte Release und die Liste der Docker-Freigaben erneut."
            : "Die Freigabe konnte nicht bestätigt werden. Prüfe die Verbindung zu GitHub und zum Runner."
      );
    }
  }

  async function submit() {
    if (disabled) return;
    if (mode === "image") return approveImage();
    setError("");
    let change: AppChange;
    if (removing) change = { method: "DELETE" };
    else if (mode === "install") {
      if (source === "github" && github) {
        change = { method: "PUT", body: { github, deviceIds: selected } };
      } else if (source !== "github" && validPackage(pkg)) {
        change = { method: "PUT", body: { package: pkg, deviceIds: selected } };
      } else {
        setError("Die Herkunft der App konnte nicht bestätigt werden.");
        return;
      }
    } else if (mode === "disable") change = { method: "PATCH", body: { enabled: false } };
    else
      change = {
        method: "PATCH",
        body: { deviceIds: selected, ...(mode === "enable" ? { enabled: true } : {}) },
      };
    try {
      await manage({ patientId, appId: pkg.manifest.id, change }).unwrap();
      onClose();
    } catch (reason) {
      const status = (reason as { status?: number }).status;
      if ((mode === "install" || mode === "enable") && source === "github") {
        if (status === 503 || (status === 403 && image)) {
          setError("Prüfe die Freigabe des Docker-Images, den App-Dienst und die Gerätekopplung.");
          return;
        }
        if (status === 409 || status === 400 || status === 404) {
          setError(
            "Das geprüfte Release stimmt nicht mehr überein oder ist nicht verfügbar. Bitte prüfe es erneut."
          );
          return;
        }
      }
      setError(
        status === 409
          ? "Die App hat sich geändert. Bitte öffne sie erneut."
          : status === 403
            ? "Keine Freigabe möglich. Prüfe deine Rechte und die Gerätekopplung."
            : status === 400
              ? "Der Server hat das Paket oder die Auswahl abgelehnt."
              : "Änderung fehlgeschlagen. Prüfe die Verbindung und versuche es erneut."
      );
    }
  }

  return (
    <Modal
      open
      onRequestClose={() => {
        if (!busy) onClose();
      }}
      modalLabel={sourceLabel(source, pkg) + " · Version " + pkg.manifest.version}
      modalHeading={pkg.manifest.name}
      danger={removing}
      secondaryButtonText="Abbrechen"
      secondaryButtonDisabled={busy}
      primaryButtonText={busy ? "Bitte warten…" : updating ? "Aktualisieren" : labels[mode]}
      primaryButtonDisabled={disabled}
      onRequestSubmit={() => void submit()}
    >
      <Stack>
        <p>
          Für <strong>{mode === "image" ? "alle Gruppen auf diesem Server" : patientName}</strong> ·{" "}
          <bdi>{pkg.manifest.id}</bdi>
        </p>
        {updating && (
          <p>
            Ersetzt „{previous.package.manifest.name}“ in Version {previous.package.manifest.version}.
            Vorhandene App-Daten bleiben erhalten.
          </p>
        )}
        {github && (
          <p>
            <strong>
              <bdi>{github.repository}</bdi> · {github.tag}
            </strong>
          </p>
        )}
        {runnerBlocked && !canApprove && (
          <Callout kind="error">
            Das Docker-Image ist auf diesem Server nicht freigegeben oder der App-Dienst ist nicht erreichbar.
            Bitte wende dich an die Serververwaltung.
          </Callout>
        )}
        {removing ? (
          <p>
            Die App und alle ihre Daten werden für diese Person dauerhaft gelöscht. Das betrifft auch alle
            freigegebenen Geräte.
          </p>
        ) : mode === "disable" ? (
          <p>Die App wird hier und auf allen Geräten deaktiviert. Ihre Daten bleiben erhalten.</p>
        ) : (
          <>{added.length > 0 && <Callout kind="warning" title="Neu angeforderte Berechtigungen">
            <ul>{added.map(label => <li key={label}>{label}</li>)}</ul>
          </Callout>}
          <Permissions pkg={pkg} previous={updating || undefined} /></>
        )}
        {editDevices && source !== "catalog" && pkg.manifest.sdkVersion === 1 && (
          <section className={styles.preview}>
            <p>Prüfe die Texte vor der Freigabe auf irreführende Angaben.</p>
            <Preview title="Vorschau auf dem Gerät" view={pkg.device} />
            <Preview title="Vorschau in der Companion App" view={pkg.companion} />
          </section>
        )}
        {editDevices && (
          <fieldset className={styles.devices}>
            <legend>Geräte freigeben</legend>
            {devices.isError ? (
              <Button kind="secondary" onClick={() => devices.refetch()}>
                Geräte erneut laden
              </Button>
            ) : !devices.currentData ? (
              <InlineLoading description="Geräte werden geladen…" />
            ) : !targets.length ? (
              <p>Kein Gerät zugeordnet.</p>
            ) : (
              targets.map((device) => (
                <Checkbox
                  key={device.id}
                  checked={selected.includes(device.id)}
                  disabled={busy || (selected.length >= 100 && !selected.includes(device.id))}
                  labelText={`${device.meta?.name || device.name || "Hallo Inge"} · ${device.id.slice(-6)}`}
                  onChange={(_, checked) =>
                    setDeviceIds(
                      checked ? [...selected, device.id] : selected.filter((id) => id !== device.id)
                    )
                  }
                />
              ))
            )}
            <Hint>
              {selected.length
                ? "Die Auswahl gilt, sobald sich die Geräte verbinden."
                : "Ohne Auswahl ist die App nur in der Companion App verfügbar."}
            </Hint>
          </fieldset>
        )}
        {github && (editDevices || mode === "image") && (
          <section className={styles.source}>
            <strong>Schlüssel-Fingerabdruck (SHA-256)</strong>
            <code className={styles.hash}>{github.fingerprint}</code>
            {firstInstall || canApprove ? (
              <>
                <p>
                  Vergleiche den Fingerabdruck über einen zweiten, vertrauenswürdigen Kanal. So prüfst du, von
                  wem die App stammt.
                  {canApprove && mode !== "image" && (
                    <>
                      {" "}
                      Wähle danach unten <strong>„{labels.image}“</strong>.
                    </>
                  )}
                </p>
                <Checkbox
                  labelText="Ich habe den Fingerabdruck abgeglichen."
                  checked={verified}
                  disabled={busy}
                  onChange={(_, checked) => {
                    setVerified(checked);
                    if (checked) approvalPanel.current?.scrollIntoView({ block: "nearest" });
                  }}
                />
              </>
            ) : (
              updating && <p>Gleiche Quelle und gleicher Schlüssel wie bei der installierten Version.</p>
            )}
            <Disclosure>
              <DisclosureTrigger>Prüfsumme des Pakets (SHA-256)</DisclosureTrigger>
              <code className={styles.hash}>{github.digest}</code>
            </Disclosure>
          </section>
        )}
        {canApprove && (
          <section ref={approvalPanel} className={styles.permissions}>
            <strong>Docker-Freigabe erforderlich</strong>
            <p>
              Prüfe Herkunft und Inhalt des Images. Die Freigabe gilt für alle Gruppen auf dem Server. Ein
              neuer Digest braucht eine neue Freigabe.
              {mode === "install" &&
                " Auch wenn du die Installation abbrichst, bleibt das Image freigegeben."}
            </p>
            {mode !== "image" && (
              <Actions>
                <Button kind="secondary" disabled={approveDisabled} onClick={() => void approveImage()}>
                  {approval.isLoading ? "Freigabe läuft…" : labels.image}
                </Button>
              </Actions>
            )}
          </section>
        )}
        {!runnerBlocked && (approval.data?.ready || mode === "image") && (
          <Callout kind="success">Das Docker-Image ist serverweit freigegeben.</Callout>
        )}
        {result.isLoading && image && mode === "install" && (
          <InlineLoading description="Release und Docker-Image werden vorbereitet. Das kann bis zu zwei Minuten dauern." />
        )}
        {stale && (
          <Callout kind="error">
            Die Einstellungen haben sich geändert. Bitte schließe die Ansicht und prüfe sie erneut.
          </Callout>
        )}
        {error && <Callout kind="error">{error}</Callout>}
      </Stack>
    </Modal>
  );
}
