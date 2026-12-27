import { useEffect, useRef, useState } from "react";
import { IconBrandGithub, IconRefresh } from "@tabler/icons-react";
import { Actions, Button, Callout, Form, InlineLoading, TextInput } from "ui";
import { AppIcon } from "ui/AppIcon";
import { marketplaceApi, type Installation } from "ducks/marketplace";
import { repositoryName, validRelease, type GitHubRelease } from "./package";
import styles from "./marketplace.module.scss";

const failures: Record<number, string> = {
  400: "Prüfe den Namen des Repositorys, das Versions-Tag und die Signatur des Hallo Inge-Pakets.",
  403: "Nur die Gruppenverwaltung kann Releases prüfen.",
  404: "Prüfe, ob das Repository öffentlich ist und die Datei omat-release.json im Release vorhanden ist.",
  409: "Das Repository oder der Signaturschlüssel stimmt nicht mit der installierten App überein.",
  429: "Zu viele GitHub-Anfragen. Bitte versuche es später erneut.",
};

type Props = {
  patientId: string;
  onPreview: (value: GitHubRelease) => string | undefined;
  installed?: Installation;
};

export default function GitHubImport({ patientId, installed, onPreview }: Props) {
  const [repository, setRepository] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState("");
  const [preview, { isLoading }] = marketplaceApi.usePreviewGitHubMutation();
  const request = useRef<ReturnType<typeof preview>>();
  useEffect(() => () => request.current?.abort(), []);

  async function check() {
    if (request.current) return;
    const repo = installed?.github?.repository || repository.trim();
    const version = tag.trim();
    const name = repositoryName(repo);
    if (!name) {
      setError("Gib ein öffentliches GitHub-Repository im Format Name/Projekt ein.");
      return;
    }
    if (version && !/^v\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) {
      setError("Verwende ein Versions-Tag wie v1.2.3 oder lasse das Feld leer.");
      return;
    }
    setError("");
    request.current = preview({ patientId, repository: repo, ...(version && { tag: version }) });
    try {
      const release = await request.current.unwrap();
      if (
        !validRelease(release) ||
        release.github.repository !== name ||
        (version && release.github.tag !== version) ||
        (installed && release.package.manifest.id !== installed.appId)
      ) {
        setError("Die Antwort enthält kein passendes Hallo Inge-Release.");
        return;
      }
      setError(onPreview(release) || "");
    } catch (reason) {
      const status = (reason as { status?: number }).status;
      setError(failures[status] || "GitHub ist zurzeit nicht erreichbar. Bitte versuche es später erneut.");
    } finally {
      request.current = undefined;
    }
  }

  return (
    <Form
      stacked={!installed}
      className={installed ? styles.update : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void check();
      }}
    >
      {!installed && (
        <div className={styles.repository}>
          <TextInput
            labelText="GitHub-Repository"
            placeholder="https://github.com/name/projekt"
            maxLength={180}
            value={repository}
            onChange={(event) => setRepository(event.target.value)}
            spellCheck={false}
            autoCapitalize="none"
            disabled={isLoading}
            autoComplete="off"
          />
          <TextInput
            labelText="Tag (optional)"
            placeholder="Neueste Version"
            maxLength={18}
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            spellCheck={false}
            autoCapitalize="none"
            disabled={isLoading}
            autoComplete="off"
          />
        </div>
      )}
      <Actions className={styles.actions}>
        <Button
          type="submit"
          kind="secondary"
          small={!!installed}
          disabled={isLoading || (!installed && !repository.trim())}
          icon={<AppIcon icon={installed ? IconRefresh : IconBrandGithub} />}
          aria-haspopup="dialog"
        >
          {installed ? "Nach Update suchen" : "Release prüfen"}
        </Button>
        {isLoading && <InlineLoading description="Release und Signatur werden geprüft…" />}
      </Actions>
      {error && <Callout kind="error">{error}</Callout>}
    </Form>
  );
}
