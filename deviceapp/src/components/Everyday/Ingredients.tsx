import { useRef, useState } from "react";
import { AccessibleButton, PatientScreen, ScreenState } from "@/components/DeviceUI";
import { useAddMarketplaceItemMutation, useMarketplaceQuery } from "@/store/marketplaceApi";
import type { AddItem } from "@/apps/marketplace/contract";
import { Board } from "./Shared";
import styles from "./everyday.module.scss";

export default function Ingredients({ ingredients, back }: { ingredients: string[]; back: () => void }) {
  const { currentData, isFetching, refetch } = useMarketplaceQuery(undefined, { refetchOnMountOrArgChange: true });
  const list = currentData?.find(app =>
    app.appId === "community.einkaufsliste" && app.package.device.type === "checklist");
  const [add, { isLoading }] = useAddMarketplaceItemMutation();
  const [selection, setSelection] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const pending = useRef(false);
  const operation = useRef<AddItem | null>(null);
  const toggle = (title: string) => {
    if (!list || pending.current || !ingredients.includes(title)) return;
    operation.current = null;
    setMessage("");
    setSelection(current => current.includes(title) ? current.filter(item => item !== title) : [...current, title]);
  };
  const submit = async () => {
    if (!list || pending.current || !selection.length) return;
    pending.current = true;
    setMessage("");
    const [title, ...additionalTitles] = selection;
    if (!operation.current || operation.current.installationId !== list.installationId) {
      operation.current = {
        action: "items.add", title, additionalTitles,
        installationId: list.installationId, operationId: crypto.getRandomValues(new Uint32Array(4)).join("-"),
      };
    }
    const result = await add({ appId: list.appId, input: operation.current });
    pending.current = false;
    if (result.error) {
      setMessage("status" in result.error && result.error.status === 409
        ? "Die Liste ist voll. Bitte weniger Zutaten auswählen."
        : "Das Speichern konnte nicht bestätigt werden. Bitte erneut versuchen.");
    } else setDone(true);
    return !result.error;
  };
  if (done) return (
    <PatientScreen ariaLabel="Einkaufsliste" onReturn={back} centered>
      <ScreenState
        kind="success"
        title={selection.length === 1 ? "Die Zutat steht auf der Einkaufsliste." : "Die Zutaten stehen auf der Einkaufsliste."}
        action={<AccessibleButton onClick={back}>Weiter zum Rezept</AccessibleButton>}
      />
    </PatientScreen>
  );
  const status = !currentData ? (isFetching ? "Einkaufsliste wird geladen …" : "Einkaufsliste nicht erreichbar.")
    : !list ? "Die Einkaufsliste lässt sich im App-Store der Begleit-App freigeben."
    : message || "Fehlende Zutaten auswählen";
  return (
    <Board
      id="kitchen" title="Zutaten" caption={selection.length + " ausgewählt"}
      contentKey="ingredients" onReturn={back}
      controls={{
        back: () => { back(); return { message: "Zurück zum Rezept." }; },
        getState: () => ({ ingredients, selected: selection }),
        actions: list && !isLoading ? [
          {
            id: "toggle_ingredient",
            description: "Wählt eine Zutat anhand ihrer Nummer aus oder hebt die Auswahl auf.",
            parameters: {
              type: "object", properties: { number: { type: "integer", minimum: 1 } },
              required: ["number"], additionalProperties: false,
            },
            parseArguments: ({ number }) => {
              if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > ingredients.length) {
                throw new Error("Unbekannte Zutat.");
              }
              return { number };
            },
            execute: ({ number }) => {
              toggle(ingredients[Number(number) - 1]);
              return { message: "Auswahl geändert." };
            },
          },
          {
            id: "add_ingredients", description: "Übernimmt die ausgewählten Zutaten in die Einkaufsliste.",
            execute: async () => {
              if (!selection.length) return { message: "Bitte zuerst die fehlenden Zutaten auswählen." };
              const saved = await submit();
              return { message: saved ? "Zutaten gespeichert." : "Das Speichern konnte nicht bestätigt werden." };
            },
          },
        ] : [],
      }}
      actions={list ? (
        <AccessibleButton
          className={styles.button} intent="primary" busy={isLoading}
          disabled={!selection.length} onClick={() => void submit()}
        >
          Zur Einkaufsliste ({selection.length})
        </AccessibleButton>
      ) : (
        <AccessibleButton className={styles.button} busy={isFetching} onClick={() => void refetch()}>
          Erneut prüfen
        </AccessibleButton>
      )}
    >
      <li className={styles.ingredient}><span role="status">{status}</span></li>
      {ingredients.map((title, index) => {
        const selected = selection.includes(title);
        return (
          <li key={title} className={styles.ingredient}>
            <strong>{index + 1}. {title}</strong>
            {list && (
              <AccessibleButton
                className={styles.button} disabled={isLoading} aria-pressed={selected}
                aria-label={title + (selected ? " abwählen" : " auswählen")}
                intent={selected ? "confirm" : "neutral"}
                onClick={() => toggle(title)}
              >
                {selected ? "Ausgewählt ✓" : "Auswählen"}
              </AccessibleButton>
            )}
          </li>
        );
      })}
    </Board>
  );
}
