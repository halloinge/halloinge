import {
  forwardRef,
  useId,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { IconAlertTriangle, IconInfoCircle, IconLoader2 } from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import cx from "classnames";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./utils";
import {
  controlBase,
  DialogSurface,
  NativeInput,
  NativeSelect,
  NativeTextArea,
  Pressable,
} from "./Controls";
import styles from "./settingsControls.module.scss";

// For setup and diagnostics. Patient actions use AccessibleButton.
const settingsButton = cva(
  "inline-flex items-center justify-center gap-2 font-bold wrap-anywhere enabled:hover:brightness-110 enabled:active:brightness-85 aria-pressed:border-focus aria-pressed:shadow-[inset_0_-4px_var(--device-focus)] aria-[current=page]:border-focus aria-[current=page]:shadow-[inset_0_-4px_var(--device-focus)]",
  {
    variants: {
      kind: {
        primary: "bg-primary-fill border-primary-border",
        secondary: "bg-surface-interactive border-border-strong",
        tertiary:
          "bg-transparent border-transparent text-[#b7d4ff] underline underline-offset-4",
        danger: "bg-danger-fill border-danger",
      },
    },
    defaultVariants: { kind: "primary" },
  },
);

type ButtonProps = ComponentPropsWithoutRef<"button"> &
  VariantProps<typeof settingsButton> & { icon?: ReactNode };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { kind, icon, children, className, ...props },
  ref,
) {
  return (
    <Pressable
      ref={ref}
      className={cn(controlBase, settingsButton({ kind }), className)}
      {...props}
    >
      {icon}
      {children}
    </Pressable>
  );
});

type FieldProps = { labelText?: ReactNode; helperText?: ReactNode };

function useField({
  id,
  labelText,
  helperText,
  "aria-describedby": describedBy,
}: FieldProps & {
  id?: string;
  "aria-describedby"?: string;
}) {
  const generated = useId();
  const controlId = id ?? generated;
  const hintId = helperText ? `${controlId}-hint` : undefined;
  return {
    attrs: { id: controlId, "aria-describedby": cx(describedBy, hintId) || undefined },
    // The plan editor already wraps its native inputs in labels.
    wrap: (control: ReactNode) =>
      labelText || helperText ? (
        <div className={styles.field}>
          {labelText && <label htmlFor={controlId}>{labelText}</label>}
          {control}
          {helperText && <small id={hintId}>{helperText}</small>}
        </div>
      ) : (
        control
      ),
  };
}

export const TextInput = forwardRef<
  HTMLInputElement,
  FieldProps & ComponentPropsWithoutRef<"input">
>(function TextInput({ labelText, helperText, ...props }, ref) {
  const field = useField({ labelText, helperText, ...props });
  return field.wrap(<NativeInput ref={ref} {...props} {...field.attrs} />);
});

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  FieldProps & ComponentPropsWithoutRef<"textarea">
>(function TextArea({ labelText, helperText, ...props }, ref) {
  const field = useField({ labelText, helperText, ...props });
  return field.wrap(<NativeTextArea ref={ref} {...props} {...field.attrs} />);
});

export const Select = forwardRef<
  HTMLSelectElement,
  FieldProps & ComponentPropsWithoutRef<"select">
>(function Select({ labelText, helperText, ...props }, ref) {
  const field = useField({ labelText, helperText, ...props });
  return field.wrap(<NativeSelect ref={ref} {...props} {...field.attrs} />);
});

export function Checkbox({
  labelText,
  ...props
}: Omit<ComponentPropsWithoutRef<"input">, "type"> & { labelText: ReactNode }) {
  return (
    <label className={styles.choice}>
      <NativeInput {...props} type="checkbox" />
      <span>{labelText}</span>
    </label>
  );
}

export function InlineLoading({
  description,
  className,
}: {
  description: ReactNode;
  className?: string;
}) {
  return (
    <span role="status" className={cx(styles.loading, className)}>
      <AppIcon icon={IconLoader2} spin />
      {description}
    </span>
  );
}

export function Callout({
  kind = "info",
  children,
}: {
  kind?: "info" | "warning";
  children: ReactNode;
}) {
  const warning = kind === "warning";
  return (
    <div
      role={warning ? "alert" : "status"}
      className={cx(styles.callout, warning && styles.warning)}
    >
      <AppIcon icon={warning ? IconAlertTriangle : IconInfoCircle} />
      <div>{children}</div>
    </div>
  );
}

type ModalProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
};

export function Modal({ open, title, children, actions, onClose }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    const opener = document.activeElement;
    node.showModal();
    node.querySelector<HTMLElement>("input:enabled, textarea:enabled, select:enabled")?.focus();
    return () => {
      node.close();
      // React may detach the dialog before the browser can restore focus.
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        document.activeElement === document.body
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <DialogSurface
      ref={dialog}
      aria-labelledby={titleId}
      className={styles.modal}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <Button kind="secondary" onClick={onClose}>
          Schließen
        </Button>
      </header>
      <div>{children}</div>
      <footer>{actions}</footer>
    </DialogSurface>
  );
}
