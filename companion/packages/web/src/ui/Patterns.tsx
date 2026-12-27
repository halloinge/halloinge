import { IconArrowDown, IconArrowUp, IconTrash } from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import type { HTMLAttributes, ReactNode } from "react";
import { Button, Tag } from "./Primitives";
import { stackClasses } from "./Controls";
import { cn } from "./utils";

type RegionProps = HTMLAttributes<HTMLElement> & {
  as?: "article" | "section" | "div" | "nav" | "figure";
};

export function Panel({ as: Element = "div", className, ...props }: RegionProps) {
  return (
    <Element
      {...props}
      data-slot="panel"
      className={cn(
        "grid min-w-0 content-start gap-4 rounded-panel border border-solid border-line bg-surface p-4 text-ink shadow-panel wrap-anywhere",
        className,
      )}
    />
  );
}

export function Stack({ as: Element = "div", className, ...props }: RegionProps) {
  return (
    <Element
      {...props}
      data-slot="stack"
      className={cn(stackClasses, className)}
    />
  );
}

export function Actions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      data-slot="actions"
      className={cn("flex min-w-0 flex-wrap items-center gap-2.5", className)}
    />
  );
}

export function Hint({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      {...props}
      className={cn("m-0 text-sm leading-normal text-muted wrap-anywhere", className)}
    />
  );
}

export function ConnectionStatus({
  name,
  online,
  onlineLabel = "Live verbunden",
  updated,
}: {
  name: ReactNode;
  online?: boolean;
  onlineLabel?: string;
  updated?: ReactNode;
}) {
  return (
    <Actions aria-live="polite" className="wrap-anywhere">
      <strong>{name}</strong>
      <Tag type={online ? "success" : "gray"}>{online ? onlineLabel : "Offline"}</Tag>
      {updated && <small className="text-muted">Stand {updated}</small>}
    </Actions>
  );
}

type PaginationProps = {
  previousLabel: string;
  nextLabel: string;
  onPrevious?: () => void;
  onNext?: () => void;
  children?: ReactNode;
};

export function Pagination({
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  children,
}: PaginationProps) {
  if (!onPrevious && !onNext && !children) return null;
  return (
    <Actions role="group" aria-label="Seitennavigation" className="justify-between">
      <Button kind="secondary" disabled={!onPrevious} onClick={onPrevious}>
        {previousLabel}
      </Button>
      {children && <Hint role="status">{children}</Hint>}
      <Button kind="secondary" disabled={!onNext} onClick={onNext}>
        {nextLabel}
      </Button>
    </Actions>
  );
}

export function SettingsIntro({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <Panel as="section" className="mb-5 grid-cols-[auto_minmax(0,1fr)] items-start">
      <span className="inline-flex text-3xl text-accent" aria-hidden>
        {icon}
      </span>
      <div className="grid gap-2 text-muted leading-normal [&_p]:m-0">
        <h3 className="m-0 text-base font-semibold text-ink">{title}</h3>
        {children}
      </div>
    </Panel>
  );
}

export function UsageMeter({
  label,
  percent,
  danger = percent >= 90,
}: {
  label: string;
  percent: number;
  danger?: boolean;
}) {
  const value = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      className="h-2.5 overflow-hidden rounded-full bg-line"
    >
      <div
        className={cn("h-full rounded-full", danger ? "bg-danger" : "bg-success")}
        style={{ width: value + "%" }}
      />
    </div>
  );
}

export function ReorderActions({
  name,
  index,
  count,
  onMove,
  onRemove,
  className,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <Actions role="group" aria-label={name} className={cn("gap-1", className)}>
      <Button
        kind="secondary"
        icon={<AppIcon icon={IconArrowUp} />}
        aria-label={name + " nach oben"}
        title="Nach oben"
        disabled={index === 0}
        onClick={() => onMove(-1)}
      />
      <Button
        kind="secondary"
        icon={<AppIcon icon={IconArrowDown} />}
        aria-label={name + " nach unten"}
        title="Nach unten"
        disabled={index + 1 >= count}
        onClick={() => onMove(1)}
      />
      <Button
        kind="danger--secondary"
        icon={<AppIcon icon={IconTrash} />}
        aria-label={name + " entfernen"}
        title="Entfernen"
        disabled={!onRemove}
        onClick={onRemove}
      />
    </Actions>
  );
}
