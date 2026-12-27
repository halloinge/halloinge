import { useRef, useState, type ReactNode } from "react";
import { IconUpload } from "@tabler/icons-react";
import { AppIcon } from "./AppIcon";
import { NativeInput, Pressable } from "./Controls";
import { Button } from "./Primitives";

type FilePickerProps = {
  label: string;
  accept: string;
  children: ReactNode;
  disabled?: boolean;
  icon?: ReactNode;
} & (
  | { multiple?: false; onSelect: (file: File) => void; dropHint?: never }
  | { multiple: true; onSelect: (files: File[]) => void; dropHint: ReactNode }
);

// The caller validates file contents, size and permissions before any upload.
export function FilePicker(props: FilePickerProps) {
  const { label, children, accept, disabled, multiple, icon } = props;
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const select = (files: File[]) => {
    if (disabled || !files.length) return;
    if (props.multiple === true) props.onSelect(files);
    else props.onSelect(files[0]);
  };
  const open = () => input.current?.click();

  return (
    <>
      <NativeInput
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          select(files);
        }}
      />
      {multiple ? (
        <Pressable
          className="flex min-h-32 min-w-0 items-center gap-4 rounded-control border-2 border-dashed border-muted bg-surface p-4 text-start text-ink hover:border-accent hover:bg-tint focus-visible:outline-2 data-[dragging]:border-accent data-[dragging]:bg-tint disabled:opacity-70 sm:px-6 [&>*]:pointer-events-none"
          aria-busy={disabled || undefined}
          disabled={disabled}
          data-dragging={dragging || undefined}
          onClick={open}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = disabled ? "none" : "copy";
            setDragging(!disabled);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            select(Array.from(event.dataTransfer.files));
          }}
        >
          <span className="grid size-13 shrink-0 place-items-center rounded-full bg-tint text-xl text-accent" aria-hidden>
            {icon ?? <AppIcon icon={IconUpload} />}
          </span>
          <span className="grid gap-1 text-muted">
            <strong className="text-base text-ink">{children}</strong>
            {props.dropHint}
          </span>
        </Pressable>
      ) : (
        <Button kind="secondary" icon={icon} disabled={disabled} onClick={open}>
          {children}
        </Button>
      )}
    </>
  );
}
