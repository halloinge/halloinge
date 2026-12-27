import { CatalogSample } from "./CatalogSample";
import { useState } from "react";
import { IconCards, IconChecklist, IconUpload, IconAppWindow } from "@tabler/icons-react";
import {
  Actions,
  Button,
  Callout,
  Disclosure,
  DisclosureTrigger,
  Hint,
  InlineLoading,
  LoadError,
  FilePicker,
  Panel,
  Stack,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { marketplaceApi, type Installation, type Marketplace } from "ducks/marketplace";
import AppSettingsPanel from "../../AppSettingsPanel";
import { packageIconId } from "../../builtins.generated";
import type { AppContext } from "../../registry";
import Builtins from "./Builtins";
import InstalledApp from "./InstalledApp";
import GitHubImport from "./GitHubImport";
import Review, { sourceLabel, type ReviewRequest } from "./Review";
import RunnerImages, { imageApproved } from "./RunnerImages";
import { maxPackageBytes, newerVersion, resolveImport, type AppPackage, type GitHubRelease } from "./package";
import styles from "./marketplace.module.scss";

function AppTitle({ pkg, source }: { pkg: AppPackage; source: Installation["source"] }) {
  const illustration = packageIconId(pkg.manifest.id);
  const [failed, setFailed] = useState<string | null>(null);
  const icon = { cards: IconCards, checklist: IconChecklist, iframe: IconAppWindow }[pkg.companion.type];
  return (
    <header className={styles.title}>
      <span className={styles.icon} data-view={pkg.companion.type}>
        {illustration && failed !== illustration ? (
          <img
            src={`/menu-icons/familiar-v1/${illustration}.png`}
            width={40}
            height={40}
            alt=""
            onError={() => setFailed(illustration)}
          />
        ) : <AppIcon icon={icon} size={26} />}
      </span>
      <div>
        <h3>
          <bdi>{pkg.manifest.name}</bdi>
        </h3>
        <span className={styles.muted}>
          {sourceLabel(source, pkg)} · {pkg.manifest.version}
        </span>
      </div>
    </header>
  );
}

function Store({ patient, organization, data }: AppContext & { data: Marketplace }) {
  const { installations, catalog, canManage } = data;
  const canManageImages = canManage && data.canManageImages === true;
  const runner = marketplaceApi.useGetRunnerImagesQuery(patient.id, {
    skip: !canManageImages,
    refetchOnMountOrArgChange: true,
    pollingInterval: 30000,
  });
  const approvals = canManageImages && !runner.isError ? runner.currentData : undefined;
  const [review, setReview] = useState<ReviewRequest>();
  const [error, setError] = useState("");
  const patientName =
    [patient.meta?.firstName, patient.meta?.lastName].filter(Boolean).join(" ") || patient.id;
  const installed = (id: string) => installations.find((entry) => entry.appId === id);
  const available = catalog.filter((pkg) => {
    const current = installed(pkg.manifest.id);
    return (
      !current ||
      (current.source === "catalog" && newerVersion(pkg.manifest.version, current.package.manifest.version))
    );
  });

  function preview(pkg: AppPackage, release?: GitHubRelease): string | undefined {
    const previous = installed(pkg.manifest.id);
    const source = release ? "github" : catalog.some((entry) => entry === pkg) ? "catalog" : "private";
    if (
      previous &&
      (source !== previous.source ||
        previous.github?.repository !== release?.github.repository ||
        previous.github?.fingerprint !== release?.github.fingerprint)
    ) {
      return "Die Herkunft oder der Signaturschlüssel passt nicht zur installierten App.";
    }
    if (previous && previous.github && previous.github.digest === release?.github.digest) {
      return "Die neueste Version ist bereits installiert.";
    }
    if (
      previous &&
      (!newerVersion(pkg.manifest.version, previous.package.manifest.version) ||
        pkg.device.type !== previous.package.device.type)
    ) {
      return "Für ein Update wird eine neuere Version mit demselben App-Typ benötigt.";
    }
    setError("");
    setReview(
      (current) =>
        current ?? {
          pkg,
          previous,
          mode: "install",
          source,
          github: release?.github,
          backendAvailable: release?.backendAvailable,
        }
    );
    return undefined;
  }

  function previewRelease(release: GitHubRelease) {
    return preview(release.package, release);
  }

  async function importFile(file?: File) {
    if (!file) return;
    if (file.size > maxPackageBytes) {
      setError("Ein App-Paket darf höchstens 64 KiB groß sein.");
      return;
    }
    try {
      setError(preview(resolveImport(JSON.parse(await file.text()), catalog)) || "");
    } catch (reason) {
      setError(
        reason instanceof Error && !(reason instanceof SyntaxError)
          ? reason.message
          : "Die Datei konnte nicht als Hallo Inge-Paket gelesen werden."
      );
    }
  }

  return (
    <div className={styles.store}>
      <Stack as="section">
        <h2>Meine Apps</h2>
        {!installations.length && (
          <Hint>Für {patientName} ist noch keine zusätzliche App installiert.</Hint>
        )}
        <Builtins patient={patient} organization={organization} />
        {installations.map((entry) => {
          const { package: pkg, source, enabled } = entry;
          const sample = canManage && source === "catalog" && catalog.find(item =>
            item.manifest.id === pkg.manifest.id && item.manifest.version === pkg.manifest.version);
          const image = pkg.manifest.sdkVersion === 2 && pkg.manifest.backend?.image;
          const manage = (mode: ReviewRequest["mode"]) =>
            setReview({ pkg, previous: entry, mode, source, github: entry.github });
          return (
            <Panel as="article" key={entry.installationId} className={styles.panel}>
              <AppTitle pkg={pkg} source={source} />
              {entry.github && (
                <Hint>
                  <bdi>{entry.github.repository}</bdi> · {entry.github.tag}
                </Hint>
              )}
              {image && approvals && entry.github && !imageApproved(approvals, image) ? (
                <Actions className={styles.actions}>
                  <span>Dieses Docker-Image ist gesperrt.</span>
                  <Button kind="secondary" aria-haspopup="dialog" onClick={() => manage("image")}>
                    Image prüfen
                  </Button>
                </Actions>
              ) : (
                <InstalledApp
                  patientId={patient.id}
                  installation={entry}
                  key={entry.github?.digest ?? pkg.manifest.version}
                />
              )}
              {sample && <CatalogSample key={"sample-" + sample.manifest.version} pkg={sample} />}
              {canManage && (
                <Disclosure className={styles.manage}>
                  <DisclosureTrigger>
                    Verwalten ·{" "}
                    {entry.deviceIds.length === 0
                      ? "Nur Companion App"
                      : entry.deviceIds.length === 1
                        ? "1 Gerät"
                        : `${entry.deviceIds.length} Geräte`}
                  </DisclosureTrigger>
                  <Actions className={styles.actions}>
                    <Button small kind="secondary" onClick={() => manage("access")}>
                      Geräte & Rechte
                    </Button>
                    <Button small kind="secondary" onClick={() => manage(enabled ? "disable" : "enable")}>
                      {enabled ? "Deaktivieren" : "Aktivieren"}
                    </Button>
                    <Button small kind="danger--secondary" onClick={() => manage("remove")}>
                      Entfernen
                    </Button>
                  </Actions>
                  {source === "github" && entry.github && (
                    <GitHubImport
                      key={entry.github.digest}
                      patientId={patient.id}
                      installed={entry}
                      onPreview={previewRelease}
                    />
                  )}
                </Disclosure>
              )}
            </Panel>
          );
        })}
      </Stack>
      {canManage ? (
        <>
          {!!available.length && (
            <Stack as="section">
              <h2>Katalog</h2>
              <div className={styles.catalog}>
                {available.map((pkg) => (
                  <Panel as="article" key={pkg.manifest.id} className={styles.panel}>
                    <AppTitle pkg={pkg} source="catalog" />
                    <p>
                      {pkg.companion.type === "checklist"
                        ? "Eine gemeinsame Liste führen und erledigte Einträge abhaken."
                        : "Textkarten auf dem Gerät und in der Companion App durchblättern."}
                    </p>
                    <CatalogSample key={pkg.manifest.version} pkg={pkg} />
                    <Button kind="secondary" aria-haspopup="dialog" onClick={() => preview(pkg)}>
                      {installed(pkg.manifest.id) ? "Update prüfen" : "Installieren"}
                    </Button>
                  </Panel>
                ))}
              </div>
            </Stack>
          )}
          <Stack as="section">
            <h2>Aus GitHub installieren</h2>
            <Hint>
              Öffentliches Repository mit einem signierten Hallo Inge-Release angeben. Vor der Installation prüfst
              du Quelle und Rechte.
            </Hint>
            <GitHubImport patientId={patient.id} onPreview={previewRelease} />
          </Stack>
          {canManageImages && (
            <RunnerImages
              patientId={patient.id}
              approvals={approvals}
              retry={runner.isError ? () => runner.refetch() : undefined}
            />
          )}
          <Stack as="section">
            <h2>Privates App-Paket</h2>
            <Hint>
              Eine .omat-Datei auswählen und vor der Installation die Zugriffe prüfen.
            </Hint>
            <FilePicker
              label="App-Paket"
              accept=".omat,.json,application/json"
              icon={<AppIcon icon={IconUpload} />}
              onSelect={importFile}
            >
              Datei auswählen
            </FilePicker>
            {error && <Callout kind="error">{error}</Callout>}
          </Stack>
          {review && (
            <Review
              review={review}
              canManageImages={canManageImages}
              approvals={approvals}
              patientId={patient.id}
              patientName={patientName}
              current={installed(review.pkg.manifest.id)}
              onClose={() => setReview(undefined)}
            />
          )}
        </>
      ) : (
        <Hint>Nur die Gruppenverwaltung kann Apps installieren und Zugriffe ändern.</Hint>
      )}
    </div>
  );
}

export default function AppStore({ patient, organization }: AppContext) {
  const query = marketplaceApi.useGetMarketplaceQuery(patient.id, {
    pollingInterval: 5000,
    refetchOnMountOrArgChange: true,
  });
  const data = query.currentData;
  return (
    <AppSettingsPanel title="App-Store">
      {query.isError ? (
        <LoadError onReload={() => query.refetch()} retryLabel="Erneut versuchen">
          Apps konnten nicht geladen werden. Prüfe deine Verbindung und Zugriffsrechte.
        </LoadError>
      ) : !data ? (
        <InlineLoading description="Apps werden geladen…" />
      ) : (
        <Store
          key={patient.id + String(data.canManage) + String(data.canManageImages)}
          patient={patient}
          organization={organization}
          data={data}
        />
      )}
    </AppSettingsPanel>
  );
}
