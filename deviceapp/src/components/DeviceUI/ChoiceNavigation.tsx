import ContentNavigation from "../MainMenu/ContentNavigation";
import { DeviceShortcuts } from "./DeviceShortcuts";

type ChoiceNavigationProps = {
  label: string;
  title: string;
  index: number;
  count: number;
  onMove: (index: number) => void;
  onSelect: () => void;
  busy?: boolean;
};

// Moving only changes the highlight. The action (e.g. starting a call)
// requires a separate selection, never an arrow key or a focus event.
export function ChoiceNavigation({
  label,
  title,
  index,
  count,
  onMove,
  onSelect,
  busy,
}: ChoiceNavigationProps) {
  if (count < 1) return null;
  const previous = index > 0 ? () => onMove(index - 1) : undefined;
  const next = index < count - 1 ? () => onMove(index + 1) : undefined;
  return (
    <>
      <DeviceShortcuts previous={previous} next={next} enter={busy ? undefined : onSelect} />
      {count > 1 && (
        <ContentNavigation
          ariaLabel={label}
          statusTitle={title}
          status={
            <span>
              {index + 1} von {count}
            </span>
          }
          previousDisabled={!previous}
          nextDisabled={!next}
          onPrevious={() => previous?.()}
          onNext={() => next?.()}
          controllerEnabled={false}
        />
      )}
    </>
  );
}
