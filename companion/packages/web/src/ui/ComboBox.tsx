import { type Ref } from "react";
import Select, { type GroupBase, type SelectInstance, type Theme } from "react-select";
import Creatable, { type CreatableProps } from "react-select/creatable";
import { cn } from "./utils";

// Keep the grouped medication list, remote places and person templates on the
// same focus, surface and selection colors. Simple choices use NativeSelect.
function theme(base: Theme): Theme {
  return {
    ...base,
    borderRadius: 12,
    spacing: { ...base.spacing, controlHeight: 44 },
    colors: {
      ...base.colors,
      primary: "var(--action)",
      primary25: "var(--tint)",
      primary50: "var(--tint)",
      neutral0: "var(--surface)",
      neutral5: "var(--canvas)",
      neutral10: "var(--tint)",
      neutral20: "var(--line)",
      neutral30: "var(--accent)",
      neutral50: "var(--muted)",
      neutral80: "var(--ink)",
    },
  };
}

type ComboBoxProps<
  Option,
  Multiple extends boolean,
  Group extends GroupBase<Option>,
> = CreatableProps<Option, Multiple, Group> & {
  ref?: Ref<SelectInstance<Option, Multiple, Group>>;
  bounded?: boolean;
  creatable?: boolean;
  people?: boolean;
};

export function ComboBox<
  Option,
  Multiple extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>,
>({ creatable, people, bounded, className, ref, ...props }: ComboBoxProps<Option, Multiple, Group>) {
  const Control = creatable ? Creatable : Select;
  return (
    <Control<Option, Multiple, Group>
      {...props}
      ref={ref}
      theme={theme}
      classNamePrefix={people ? "react-select" : "ui-react-select"}
      className={cn("min-w-0 text-ink", bounded && "max-w-[35em]", className)}
    />
  );
}
