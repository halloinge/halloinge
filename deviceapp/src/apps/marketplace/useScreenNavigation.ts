import { useRegisterActiveAppControls } from "@/components/DeviceControl";

// Only the host's fixed labels and numeric positions enter the voice context.
// Neither third-party text nor private checklist entries are assistant inputs.
export function useScreenNavigation(
  label: "Karten" | "Liste",
  index: number,
  count: number,
  select: (position: number) => void,
  onReturn: () => void,
) {
  const go = (delta: number) => {
    const position = Math.max(0, Math.min(count - 1, index + delta));
    select(position);
    return { message: `${position + 1} von ${count}` };
  };
  const previous = () => go(-1);
  const next = () => go(1);
  useRegisterActiveAppControls({
    id: label === "Karten" ? "installed_cards" : "installed_checklist",
    label,
    back: () => {
      onReturn();
      return { message: "Zurück zur vorherigen Ansicht." };
    },
    ...(count > 1 ? { previous, next } : {}),
    getNavigation: () => ({
      kind: "item",
      current: index + 1,
      total: count,
      currentLabel: null,
      previousLabel: null,
      nextLabel: null,
      hasPrevious: index > 0,
      hasNext: index < count - 1,
    }),
  });
  return { previous, next };
}
