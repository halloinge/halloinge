import type { ComponentPropsWithoutRef, ReactNode } from "react";
import ContentNavigation from "../MainMenu/ContentNavigation";
import ReturnButton from "../MainMenu/ReturnButton";
import { cn } from "./utils";

type StandardFlowProps = ComponentPropsWithoutRef<"section"> & {
  onReturn: () => void;
  returnAriaLabel?: string;
  actions?: ReactNode;
  description: string;
  position: ReactNode;
  onPrevious: () => void;
  onNext: () => void;
  atStart: boolean;
  atEnd: boolean;
  navigationLabel: string;
  controllerEnabled?: boolean;
};

export function StandardFlow({
  children,
  className,
  actions,
  description,
  position,
  onReturn,
  returnAriaLabel,
  onPrevious,
  onNext,
  atStart,
  atEnd,
  navigationLabel,
  controllerEnabled,
  ...props
}: StandardFlowProps) {
  return (
    <section
      {...props}
      data-slot="standard-flow"
      className={cn(
        "relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-canvas text-text",
        className,
      )}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-5">
        <ReturnButton inline onReturn={onReturn} ariaLabel={returnAriaLabel} />
        {actions}
      </header>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-stretch justify-center">
        {children}
      </div>
      <ContentNavigation
        ariaLabel={navigationLabel}
        controllerEnabled={controllerEnabled}
        statusTitle={description}
        status={<span>{position}</span>}
        previousDisabled={atStart}
        nextDisabled={atEnd}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    </section>
  );
}
