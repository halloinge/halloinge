import { useCallback, useEffect, useRef, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { v4 as uuid } from "uuid";
import {
  Actions,
  Button,
  Callout,
  Checkbox,
  Form,
  Hint,
  Pagination,
  Panel,
  Stack,
  TextInput,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { marketplaceApi, type Installation, type ListAction } from "ducks/marketplace";
import { validFramePackage, validReference, type Checklist, type TextCard } from "./package";
import IsolatedApp from "./IsolatedApp";
import styles from "./marketplace.module.scss";

function Cards({ cards }: { cards: TextCard[] }) {
  const [index, setIndex] = useState(0);
  return (
    <Panel className={styles.card}>
      <div aria-live="polite">
        <strong>{cards[index].title}</strong>
        <p>{cards[index].body}</p>
      </div>
      {cards.length > 1 && (
        <Pagination
          previousLabel="Vorige Karte"
          nextLabel="Nächste Karte"
          onPrevious={index > 0 ? () => setIndex(index - 1) : undefined}
          onNext={index + 1 < cards.length ? () => setIndex(index + 1) : undefined}
        >
          {index + 1} von {cards.length}
        </Pagination>
      )}
    </Panel>
  );
}

type InstalledProps = { patientId: string; installation: Installation };

function SharedList({ patientId, installation, view }: InstalledProps & { view: Checklist }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [runAction, { isLoading }] = marketplaceApi.useRunListActionMutation();
  const pending = useRef<Extract<ListAction, { action: "items.add" }>>();
  const { installationId, appId, items } = installation;
  const full = items.length >= 500;
  const available = items.filter((item) => !item.done).length;

  async function send(action: ListAction) {
    setError("");
    try {
      await runAction({ patientId, appId, installationId, action }).unwrap();
      if (action.action === "items.add") {
        pending.current = undefined;
        setTitle((current) => (current.trim() === action.title ? "" : current));
      }
    } catch (reason) {
      const status = (reason as { status?: number }).status;
      setError(
        status === 409
          ? action.action === "items.setDone"
            ? "Der Eintrag wurde inzwischen geändert. Bitte nochmals prüfen."
            : "Die Liste ist voll."
          : status === 403
            ? "Kein Zugriff mehr auf diese Liste."
            : "Speichern fehlgeschlagen. Bitte erneut versuchen."
      );
    }
  }

  function add(value: string) {
    if (full || !value || isLoading) return;
    if (/\p{Cc}/u.test(value)) {
      setError("Bitte verwende keine Steuerzeichen im Eintrag.");
      return;
    }
    // Keep the receipt on a retry after a lost response.
    if (pending.current?.title !== value) {
      pending.current = { action: "items.add", title: value, operationId: uuid() };
    }
    void send(pending.current);
  }

  return (
    <Stack>
      {full ? (
        <p>Die Liste enthält bereits 500 Einträge.</p>
      ) : (
        <>
          <Form
            className={styles.entry}
            onSubmit={(event) => {
              event.preventDefault();
              add(title.trim());
            }}
          >
            <TextInput
              labelText="Neuer Eintrag"
              hideLabel
              placeholder="Neuer Eintrag"
              value={title}
              maxLength={160}
              onChange={(event) => setTitle(event.target.value)}
            />
            <Button
              type="submit"
              disabled={isLoading || !title.trim()}
              aria-label="Eintrag hinzufügen"
              icon={<AppIcon icon={IconPlus} />}
            />
          </Form>
          {!!view.quickAdd.length && (
            <Actions className={styles.actions}>
              {view.quickAdd.map((value) => (
                <Button
                  small
                  kind="secondary"
                  key={value}
                  disabled={isLoading}
                  icon={<AppIcon icon={IconPlus} />}
                  onClick={() => add(value)}
                >
                  {value}
                </Button>
              ))}
            </Actions>
          )}
        </>
      )}
      {error && <Callout kind="error">{error}</Callout>}
      <Hint role="status">
        {items.length ? `${available} offen · ${items.length - available} erledigt` : "Noch keine Einträge"}
      </Hint>
      <ul className={styles.items}>
        {items.map((item) => (
          <li key={item.id}>
            <Checkbox
              checked={item.done}
              disabled={isLoading}
              labelText={item.done ? <s>{item.title}</s> : item.title}
              onChange={(_, done) =>
                void send({
                  action: "items.setDone",
                  id: item.id,
                  done,
                  expectedRevision: item.revision,
                })
              }
            />
          </li>
        ))}
      </ul>
    </Stack>
  );
}

// Only the trusted host chooses the target, version and patient. Never expose
// the request object, response metadata, credentials or identity to app code.
function InteractiveApp({ patientId, installation }: InstalledProps) {
  const { appId, installationId, package: pkg, github, source } = installation;
  const [open, setOpen] = useState(false);
  const [call] = marketplaceApi.useInvokeAppMutation();
  const request = useRef<ReturnType<typeof call>>();
  const digest = github?.digest;
  useEffect(() => () => request.current?.abort(), [open]);
  const invoke = useCallback(
    async (payload: unknown) => {
      if (!digest || request.current) throw new Error("Anfrage nicht möglich.");
      const pending = call({ patientId, appId, installationId, digest, payload });
      request.current = pending;
      try {
        return (await pending.unwrap()).result;
      } catch {
        throw new Error("Anfrage fehlgeschlagen.");
      } finally {
        request.current = undefined;
      }
    },
    [call, patientId, appId, installationId, digest]
  );

  if (
    source !== "github" ||
    pkg.manifest.id !== appId ||
    digest !== installation.digest ||
    !validReference(github, pkg.manifest.version) ||
    !validFramePackage(pkg)
  ) {
    return <Callout kind="error">Diese App kann nicht sicher geöffnet werden.</Callout>;
  }
  const allowed = pkg.manifest.permissions.companion.includes("backend.invoke");
  return (
    <Stack>
      <Actions className={styles.actions}>
        <Button kind={open ? "secondary" : "primary"} onClick={() => setOpen(!open)}>
          {open ? "App schließen" : "App öffnen"}
        </Button>
        <span className={styles.muted}>{allowed ? "Mit eigenem App-Container" : "Ohne Backend-Zugriff"}</span>
      </Actions>
      {open && (
        <>
          <Hint>Community-App · Gib keine Zugangsdaten ein.</Hint>
          <IsolatedApp title={pkg.manifest.name} view={pkg.companion} invoke={allowed ? invoke : undefined} />
        </>
      )}
    </Stack>
  );
}

export default function InstalledApp(props: InstalledProps) {
  const { enabled, package: pkg } = props.installation;
  if (!enabled) return <p>Diese App ist deaktiviert.</p>;
  const view = pkg.companion;
  if (view.type === "iframe") return <InteractiveApp {...props} />;
  return view.type === "cards" ? <Cards cards={view.cards} /> : <SharedList {...props} view={view} />;
}
