import { useKeyboardNavigation } from "@/lib/deviceKeyboard";
import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import { useRef, useState } from "react";
import { IconCheck, IconPlus } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  ChoiceNavigation,
  AccessibleButton,
  ContentNavigation,
  ReturnButton,
  ScreenTitle,
  StatusIndicator,
  Form,
  NativeInput,
} from "@/components/DeviceUI";
import OnScreenKeyboard from "@/components/Settings/OnScreenKeyboard";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { useAddMarketplaceItemMutation } from "@/store/marketplaceApi";
import { type DeviceInstallation, type AddItem } from "./contract";
import { useScreenNavigation } from "./useScreenNavigation";
import styles from "./marketplace.module.scss";

const PAGE_SIZE = 4;
type Props = {
  app: DeviceInstallation;
  quickAdd: string[];
  onReturn: () => void;
};

export default function Checklist({ app, quickAdd, onReturn }: Props) {
  const [view, setView] = useState<"list" | "choose" | "write">("list");
  const [draft, setDraft] = useState("");
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [selection, setSelection] = useState(0);
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [add, { isLoading }] = useAddMarketplaceItemMutation();
  const operation = useRef<AddItem | null>(null);
  const pending = useRef(false);
  const controller = useSelectionNavigation();
  const keyboard = useKeyboardNavigation();
  const choices = useRef<Array<HTMLButtonElement | null>>([]);
  const { inputMode } = useKeyboardMode();
  const pages = Math.max(1, Math.ceil(app.items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const items = app.items.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const sections = useReadingPages<HTMLDivElement>(`${view}:${currentPage}:${items.length}`);
  const back = () => {
    setError("");
    setShowKeyboard(false);
    if (view === "list") onReturn();
    else setView(view === "write" && quickAdd.length ? "choose" : "list");
  };
  const { previous, next } = useScreenNavigation(
    "Liste",
    view === "list" ? currentPage : view === "choose" ? selection : 0,
    view === "list" ? pages : view === "choose" ? quickAdd.length + 1 : 1,
    view === "list" ? setPage : setSelection,
    back,
  );

  const submit = async (value: string) => {
    const title = value.trim();
    if (!title || pending.current) return;
    pending.current = true;
    setError("");
    setShowKeyboard(false);
    // Retrying an ambiguous network failure must not insert the same item twice.
    if (operation.current?.title !== title) {
      operation.current = {
        action: "items.add",
        installationId: app.installationId,
        operationId: crypto.getRandomValues(new Uint32Array(4)).join("-"),
        title,
      };
    }
    const result = await add({ appId: app.appId, input: operation.current });
    pending.current = false;
    if (result.error) {
      const status = "status" in result.error && result.error.status;
      setError(
        status === 409
          ? "Die Liste ist voll. Bitte in der Begleit-App prüfen."
          : "Der Eintrag konnte nicht bestätigt werden. Bitte erneut versuchen.",
      );
      return;
    }
    operation.current = null;
    setPage(Math.floor(app.items.length / PAGE_SIZE));
    setNotice(`„${title}“ wurde hinzugefügt.`);
    setDraft("");
    setView("list");
  };

  const startWriting = () => {
    setError("");
    setView("write");
    setShowKeyboard(true);
  };
  return (
    <main className={styles.screen}>
      <header className={styles.header}>
        <ReturnButton
          inline
          onReturn={back}
          ariaLabel={view === "list" ? "Zurück zum Hauptmenü" : "Zurück"}
        />
        <ScreenTitle>
          {view === "list" ? app.package.manifest.name : "Eintrag hinzufügen"}
        </ScreenTitle>
      </header>

      {view === "list" ? (
        <>
          <div ref={sections.ref} className={styles.listContent}>
            <AccessibleButton
              intent="primary"
              role="enter"
              icon={<AppIcon icon={IconPlus} />}
              iconReverse
              onClick={() => {
                setNotice("");
                if (quickAdd.length) setView("choose");
                else startWriting();
              }}
            >
              Eintrag hinzufügen
            </AccessibleButton>
            {notice && (
              <StatusIndicator announce kind="success">
                {notice}
              </StatusIndicator>
            )}
            {items.length ? (
              <ul className={styles.list}>
                {items.map((item) => (
                  <li key={item.id}>
                    <bdi>{item.title}</bdi>
                    {item.done && (
                      <span>
                        <AppIcon icon={IconCheck} /> Erledigt
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>Die Liste ist noch leer.</p>
            )}
          </div>
          {(pages > 1 || sections.total > 1) && (
            <ContentNavigation
              ariaLabel="Liste durchblättern"
              statusTitle={app.package.manifest.name}
              previousDisabled={!currentPage && !sections.previous}
              nextDisabled={currentPage === pages - 1 && !sections.next}
              onPrevious={sections.previous ?? previous}
              onNext={sections.next ?? next}
              status={
                `${currentPage + 1} von ${pages}` +
                (sections.total > 1 ? ` · Abschnitt ${sections.page} von ${sections.total}` : "")
              }
            />
          )}
        </>
      ) : view === "choose" ? (
        <>
          <div className={styles.choices}>
            {[...quickAdd, "Eigener Eintrag"].map((choice, index) => {
              const custom = index === quickAdd.length;
              const selected = controller && selection === index;
              return (
                <AccessibleButton
                  key={index}
                  intent={custom ? "primary" : "neutral"}
                  ref={(node) => {
                    choices.current[index] = node;
                  }}
                  className={selected ? styles.selected : undefined}
                  disabled={isLoading}
                  onFocus={() => setSelection(index)}
                  onClick={() => (custom ? startWriting() : void submit(choice))}
                >
                  {choice}
                </AccessibleButton>
              );
            })}
          </div>
          <ChoiceNavigation
            label="Eintrag auswählen"
            title={quickAdd[selection] ?? "Eigener Eintrag"}
            index={selection}
            count={quickAdd.length + 1}
            onMove={(position) => {
              setSelection(position);
              choices.current[position]?.scrollIntoView({ block: "nearest" });
            }}
            onSelect={() => choices.current[selection]?.click()}
            busy={isLoading}
          />
        </>
      ) : (
        <>
          <Form
            className={styles.entry}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(draft);
            }}
          >
            <NativeInput
              aria-label="Eigener Eintrag"
              autoFocus
              autoComplete="off"
              inputMode={inputMode}
              maxLength={160}
              value={draft}
              disabled={isLoading}
              onChange={(event) => setDraft(event.target.value)}
              onClick={() => setShowKeyboard(true)}
            />
            <AccessibleButton
              type="submit"
              intent="primary"
              disabled={!draft.trim()}
              busy={isLoading}
            >
              Hinzufügen
            </AccessibleButton>
          </Form>
          {showKeyboard && !keyboard && (
            <OnScreenKeyboard
              targetLabel="Eintrag"
              onPress={(value) =>
                setDraft((text) => (text + value.replace(/\t/g, " ")).slice(0, 160))
              }
              onBackspace={() => setDraft((text) => Array.from(text).slice(0, -1).join(""))}
              onClear={() => setDraft("")}
              onHide={() => setShowKeyboard(false)}
              onEnter={() => void submit(draft)}
            />
          )}
        </>
      )}
      {error && (
        <StatusIndicator announce kind="error">
          {error}
        </StatusIndicator>
      )}
    </main>
  );
}
