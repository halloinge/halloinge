import { ChoiceNavigation, PatientScreen, SelectableCard, SelectableGrid } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import styles from "./collection.module.scss";

export function MediaChoices({ id, title, labels, position, select, open, onReturn }: {
  id: "photos" | "tv_guide"; title: string; labels: string[]; position: number;
  select: (position: number) => void; open: (position: number) => void; onReturn: () => void;
}) {
  const index = Math.min(position, labels.length - 1);
  const move = (offset: number) => {
    const next = Math.max(0, Math.min(index + offset, labels.length - 1));
    select(next);
    return { message: "Auswahl " + (next + 1) + " von " + labels.length };
  };
  useRegisterActiveAppControls({
    id, label: title, next: () => move(1), previous: () => move(-1),
    actions: [{
      id: "open_selected", description: "Öffnet den gerade ausgewählten Eintrag.",
      endAssistantSession: id === "tv_guide",
      execute: () => { open(index); return { message: "Ausgewählter Eintrag wird geöffnet." }; },
    }],
    getState: () => ({ screen: "library" }),
    getNavigation: () => ({
      kind: "item", current: index + 1, total: labels.length,
      previousLabel: labels[index - 1] ?? null, currentLabel: labels[index], nextLabel: labels[index + 1] ?? null,
      hasPrevious: index > 0, hasNext: index < labels.length - 1,
    }),
  }, labels.length > 0);
  if (!labels.length) return null;
  return <PatientScreen title={title} ariaLabel={title} onReturn={onReturn}
    footer={<ChoiceNavigation label={title} title={labels[index]} index={index} count={labels.length}
      onMove={select} onSelect={() => open(index)} />}>
    <SelectableGrid className={styles.collection} ariaLabel={title}>
      {labels.map((label, i) => <SelectableCard type="button" key={i} title={label} aria-label={label}
        selected={index === i} onFocus={() => select(i)} onClick={() => { select(i); open(i); }} />)}
    </SelectableGrid>
  </PatientScreen>;
}
