import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { IconCircleCheck } from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import { AccessibleButton } from "@/components/AccessibleButton";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import styles from "./selectableCard.module.scss";

type SelectableCardProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children" | "role" | "title"
> & {
  appearance?: "default" | "light";
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  media?: ReactNode;
  mediaFit?: "cover" | "contain";
  meta?: ReactNode;
  selected?: boolean;
  busy?: boolean;
};

export const SelectableCard = forwardRef<HTMLButtonElement, SelectableCardProps>(
  function SelectableCard(
    {
      appearance = "default",
      title,
      description,
      eyebrow,
      media,
      mediaFit = "cover",
      meta,
      selected = false,
      busy = false,
      className,
      ...props
    },
    ref,
  ) {
    const selectionNavigation = useSelectionNavigation();
    const showSelectedState = selected && selectionNavigation;
    const mark = useRef<HTMLSpanElement>(null);
    useEffect(() => {
      const button = mark.current?.closest("button");
      if (selected && (selectionNavigation || button?.closest('[data-slot="choice-panel"]'))) {
        button?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }, [selected, selectionNavigation]);

    return (
      <AccessibleButton
        {...props}
        ref={ref}
        kind="hidden"
        busy={busy}
        className={[
          styles.card,
          appearance === "light" ? styles.light : "",
          showSelectedState ? styles.selected : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        aria-pressed={props["aria-pressed"] ?? (selected || undefined)}
      >
        {media ? (
          <span
            className={[styles.media, mediaFit === "contain" ? styles.containMedia : ""]
              .filter(Boolean)
              .join(" ")}
          >
            {media}
          </span>
        ) : null}
        <span ref={mark} className={styles.copy}>
          {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
          <strong>{title}</strong>
          {description ? <span className={styles.description}>{description}</span> : null}
          {meta ? <span className={styles.meta}>{meta}</span> : null}
        </span>
        {showSelectedState ? (
          <span className={styles.selectedMark} aria-label="Ausgewählt">
            <AppIcon icon={IconCircleCheck} />
          </span>
        ) : null}
      </AccessibleButton>
    );
  },
);

type SelectableGridProps = {
  ariaLabel: string;
  children: ReactNode;
  className?: string;
};

export function SelectableGrid({ ariaLabel, children, className }: SelectableGridProps) {
  return (
    <div
      className={[styles.grid, className].filter(Boolean).join(" ")}
      role="group"
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
}
