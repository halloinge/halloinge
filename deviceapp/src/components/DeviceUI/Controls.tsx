import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { mergeProps, useFocusRing } from "react-aria";
import { Form as AriaForm, Input, TextArea } from "react-aria-components";
import { cva } from "class-variance-authority";
import { cn } from "./utils";

type FormProps = Omit<ComponentPropsWithoutRef<typeof AriaForm>, "validationBehavior"> &
  Pick<ComponentPropsWithoutRef<"form">, "rel" | "noValidate" | "onChange">;

export const Form = forwardRef<HTMLFormElement, FormProps>(function Form(
  { noValidate, ...props },
  ref,
) {
  return <AriaForm {...props} ref={ref} validationBehavior={noValidate ? "aria" : "native"} />;
});

// Preserve native click, form, drag and pointer-capture events (e.g. piano keys).
// React Aria tracks focus modality without adding a second activation handler.
export const Pressable = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<"button">>(
  function Pressable({ type = "button", className, ...props }, ref) {
    const { focusProps, isFocusVisible } = useFocusRing();
    return (
      <button
        {...mergeProps(focusProps, props)}
        ref={ref}
        type={type}
        data-slot="button"
        data-focus-visible={isFocusVisible || undefined}
        className={cn(
          "cursor-pointer disabled:cursor-not-allowed data-[focus-visible]:outline-focus",
          className,
        )}
      />
    );
  },
);

export const Anchor = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<"a">>(
  function Anchor({ className, ...props }, ref) {
    return (
      <a
        ref={ref}
        data-slot="link"
        className={cn("underline-offset-4 focus-visible:outline-focus", className)}
        {...props}
      />
    );
  },
);

export const controlBase =
  "min-h-settings min-w-0 max-w-full rounded-control border-2 border-solid px-4 py-3 text-text leading-[1.35] disabled:cursor-not-allowed disabled:opacity-55";
const field = cn(
  controlBase,
  "w-full bg-surface-raised border-border-strong focus-visible:border-focus aria-invalid:border-danger",
);

const inputStyle = cva("min-w-0", {
  variants: {
    variant: {
      field,
      choice: "size-6 shrink-0 accent-primary-fill",
      range: "w-full min-h-settings accent-primary-fill",
      color: "size-settings cursor-pointer rounded-control border border-solid border-border",
      file: "max-w-full file:cursor-pointer file:rounded-control file:border-0 file:bg-primary-fill file:px-3 file:py-2 file:text-white",
      embedded: "",
    },
  },
});

type InputProps = ComponentPropsWithoutRef<"input"> & { embedded?: boolean };

export const NativeInput = forwardRef<HTMLInputElement, InputProps>(function NativeInput(
  { className, embedded, type, ...props },
  ref,
) {
  const variant =
    embedded || type === "hidden"
      ? "embedded"
      : type === "checkbox" || type === "radio"
        ? "choice"
        : type === "range"
          ? "range"
          : type === "file"
            ? "file"
            : type === "color"
              ? "color"
              : "field";
  return (
    <Input
      {...props}
      ref={ref}
      type={type}
      data-slot="input"
      className={cn(inputStyle({ variant }), className)}
    />
  );
});

export const NativeTextArea = forwardRef<
  HTMLTextAreaElement,
  ComponentPropsWithoutRef<"textarea">
>(function NativeTextArea({ className, ...props }, ref) {
  return (
    <TextArea
      ref={ref}
      data-slot="textarea"
      className={cn(field, "resize-y", className)}
      {...props}
    />
  );
});

export const NativeSelect = forwardRef<HTMLSelectElement, ComponentPropsWithoutRef<"select">>(
  function NativeSelect({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        data-slot="select"
        className={cn(field, "cursor-pointer text-ellipsis", className)}
        {...props}
      />
    );
  },
);

// Keep the browser top layer and the imperative showModal()/close() contract
// for full-screen video, nested tools, Escape and focus restoration.
export const DialogSurface = forwardRef<HTMLDialogElement, ComponentPropsWithoutRef<"dialog">>(
  function DialogSurface({ className, ...props }, ref) {
    return (
      <dialog
        ref={ref}
        data-slot="dialog"
        className={cn(
          "box-border border-0 bg-surface text-text backdrop:bg-black/60",
          className,
        )}
        {...props}
      />
    );
  },
);

export function Disclosure({ className, ...props }: ComponentPropsWithoutRef<"details">) {
  return (
    <details
      data-slot="disclosure"
      className={cn("min-w-0 open:[&>summary]:font-bold", className)}
      {...props}
    />
  );
}

export function DisclosureTrigger({
  className,
  ...props
}: ComponentPropsWithoutRef<"summary">) {
  return (
    <summary
      data-slot="trigger"
      className={cn(
        "min-h-settings cursor-pointer content-center rounded-control font-semibold",
        className,
      )}
      {...props}
    />
  );
}

export const DataTable = forwardRef<
  HTMLTableElement,
  ComponentPropsWithoutRef<"table"> & { embedded?: boolean }
>(function DataTable({ embedded, className, ...props }, ref) {
  return (
    <table
      ref={ref}
      data-slot="table"
      className={cn(
        !embedded &&
          "w-full border-collapse text-start tabular-nums [&_th]:text-start [&_th]:font-bold [&_th]:text-text-secondary [&_td]:border-b [&_td]:border-solid [&_td]:border-x-0 [&_td]:border-t-0 [&_td]:border-border [&_td]:py-2 [&_th]:py-2",
        className,
      )}
      {...props}
    />
  );
});
