import { Switch } from "react-aria-components";
import { useId, type ReactNode } from "react";

type SwitchRowProps = {
  checked: boolean;
  label: string;
  description: ReactNode;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

export function SwitchRow({
  checked,
  label,
  description,
  onChange,
  disabled,
  ...props
}: SwitchRowProps) {
  const hint = useId();
  return (
    <Switch
      {...props}
      aria-label={props["aria-label"] ?? label}
      aria-describedby={hint}
      isSelected={checked}
      isDisabled={disabled}
      onChange={onChange}
      className="group flex min-h-touch cursor-pointer items-center justify-between gap-4 rounded-control border-2 border-solid border-border bg-surface-raised p-4 text-text data-[focus-visible]:outline-4 data-[focus-visible]:outline-offset-4 data-[focus-visible]:outline-focus data-[disabled]:opacity-55"
    >
      <span className="grid min-w-0 gap-1">
        <strong className="text-[1.2rem] leading-tight">{label}</strong>
        <span id={hint} className="text-base leading-snug text-text-secondary">
          {description}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="box-border flex h-9 w-16 shrink-0 items-center rounded-full border-2 border-solid border-border-strong bg-surface-interactive px-1 group-data-[selected]:border-primary-border group-data-[selected]:bg-primary-fill"
      >
        <span className="size-6 rounded-full bg-white group-data-[selected]:translate-x-7 motion-safe:transition-transform" />
      </span>
    </Switch>
  );
}
