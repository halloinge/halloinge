import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { focusDeviceControl, type DeviceField } from "@/lib/deviceKeyboard";
import OnScreenKeyboard from "../Settings/OnScreenKeyboard";
import { AccessibleButton } from "../AccessibleButton";
import ReturnButton from "../MainMenu/ReturnButton";
import { DialogSurface } from "./Controls";

// Keep edits local until confirmed. The original form still owns validation,
// events and persistence. Escape always discards the draft.
function FieldDialog({ field, close }: { field: DeviceField; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(field.value);
  const label =
    field.getAttribute("aria-label") || field.labels?.[0]?.innerText || field.name || "Eingabe";
  const choices = field instanceof HTMLSelectElement ? Array.from(field.options) : null;
  const slider = field instanceof HTMLInputElement && field.type === "range";
  const masked = field.type === "password";
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const observer = new MutationObserver(() => {
      if (
        !field.isConnected ||
        field.disabled ||
        field.closest("[inert],[hidden]") ||
        document.querySelector('[role="alertdialog"], [data-device-overlay]')
      )
        close();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-device-overlay", "hidden", "disabled", "inert"],
    });
    return () => {
      observer.disconnect();
      node.close();
      requestAnimationFrame(() => focusDeviceControl(field));
    };
  }, [field, close]);
  const confirm = (value: string) => {
    if (field.isConnected && !field.disabled && field.value !== value) {
      // Use the native setter so controlled React fields see the change.
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
      setter?.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    close();
  };
  const adjust = (direction: number) => {
    if (!(field instanceof HTMLInputElement)) return;
    const input = field.cloneNode() as HTMLInputElement;
    input.value = draft;
    if (input.step === "any") input.step = "1";
    input.stepUp(direction);
    setDraft(input.value);
  };

  return (
    <DialogSurface
      ref={dialog}
      aria-label={label}
      className="m-auto max-h-[96dvh] w-[96vw] max-w-[80rem] overflow-auto rounded-control p-5"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="flex items-center justify-between gap-5">
        <ReturnButton inline onReturn={close} ariaLabel="Zurück ohne Änderung" />
        <strong className="min-w-0 text-2xl">{label}</strong>
        {!choices && (
          <AccessibleButton intent="primary" onClick={() => confirm(draft)}>
            Übernehmen
          </AccessibleButton>
        )}
      </header>
      {choices ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {choices.map((option, i) => (
            <AccessibleButton
              key={i}
              aria-pressed={option.selected}
              disabled={option.matches(":disabled")}
              onClick={() => confirm(option.value)}
            >
              {option.label}
            </AccessibleButton>
          ))}
        </div>
      ) : (
        <>
          <output
            ref={(node) => {
              if (node) node.scrollTop = node.scrollHeight;
            }}
            className="my-4 block max-h-[20dvh] overflow-auto min-h-12 whitespace-pre-wrap break-all rounded-control bg-canvas p-3 text-2xl"
          >
            {masked ? "•".repeat(draft.length) : draft}
          </output>
          {slider ? (
            <div className="flex justify-center gap-4">
              <AccessibleButton onClick={() => adjust(-1)}>Weniger</AccessibleButton>
              <AccessibleButton onClick={() => adjust(1)}>Mehr</AccessibleButton>
            </div>
          ) : (
            <OnScreenKeyboard
              fourKeys
              allowNewLine={field instanceof HTMLTextAreaElement}
              onPress={(value) => {
                if (field instanceof HTMLSelectElement) return;
                const text = draft + value;
                if (field.maxLength < 0 || text.length <= field.maxLength) setDraft(text);
              }}
              onBackspace={() => setDraft(Array.from(draft).slice(0, -1).join(""))}
              onClear={() => setDraft("")}
              onHide={close}
              onEnter={field instanceof HTMLTextAreaElement ? undefined : () => confirm(draft)}
            />
          )}
        </>
      )}
    </DialogSurface>
  );
}

export function DeviceFieldEditor() {
  const [field, setField] = useState<DeviceField | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const field = event.target;
      if (
        field instanceof HTMLSelectElement ||
        ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
          !field.readOnly)
      ) {
        setField(field);
      }
    };
    document.addEventListener("device-edit", open);
    return () => document.removeEventListener("device-edit", open);
  }, []);
  return field ? <FieldDialog field={field} close={() => setField(null)} /> : null;
}
