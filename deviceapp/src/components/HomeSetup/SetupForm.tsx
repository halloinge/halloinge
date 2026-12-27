import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconKeyboard } from "@tabler/icons-react";
import { AppIcon, Button, Form } from "@/components/DeviceUI";
import OnScreenKeyboard from "@/components/Settings/OnScreenKeyboard";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { useKeyboardNavigation } from "@/lib/deviceKeyboard";
import styles from "./setup.module.scss";

type Props = {
  id: string;
  children: ReactNode;
  submit: string;
  submitId?: string;
  busy?: boolean;
  hasFields?: boolean;
  onSubmit: (data: Record<string, string>) => void;
};

export default function SetupForm({ id, children, submit, submitId, busy, hasFields = true, onSubmit }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const target = useRef<HTMLInputElement | null>(null);
  const [field, setField] = useState<HTMLInputElement | null>(null);
  const { webKeyboard, preference } = useKeyboardMode();
  const navigating = useKeyboardNavigation();
  const visible = field && webKeyboard && !navigating && !busy;
  useEffect(() => {
    if (!visible) return;
    field.scrollIntoView({ block: "center" });
    function hide(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setField(null);
      }
    }
    window.addEventListener("keydown", hide, true);
    return () => window.removeEventListener("keydown", hide, true);
  }, [field, visible]);

  function edit(value: string, clear = false) {
    if (!field) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const from = !value && start === end ? Math.max(0, start - 1) : start;
    const text = clear ? "" : field.value.slice(0, from) + value + field.value.slice(end);
    if (field.maxLength >= 0 && text.length > field.maxLength) return;
    field.focus({ preventScroll: true });
    field.value = text;
    if (field.selectionStart !== null) field.setSelectionRange(from + value.length, from + value.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function selectField(node: EventTarget | null, touch: boolean) {
    if (!(node instanceof HTMLInputElement) || node.type === "checkbox") return;
    target.current = node;
    if (webKeyboard && (touch || preference === "web" || field)) setField(node);
  }
  return <div className={styles.fields}
      onFocus={e => selectField(e.target, false)}
      onPointerDown={e => selectField(e.target, e.pointerType === "touch")}>
    <Form ref={form} id={id} autoComplete="off" className={visible ? styles.typing : styles.form}
      onSubmit={event => {
        event.preventDefault();
        if (busy) return;
        setField(null);
        onSubmit(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
      }}>
      {children}
      <div className={styles.actions}>
        {hasFields && webKeyboard && !visible && <Button kind="secondary" icon={<AppIcon icon={IconKeyboard} />}
          onClick={() => {
            const input = target.current?.getClientRects().length ? target.current : form.current?.querySelector("input");
            if (input) { input.focus(); setField(input); }
          }}>Tastatur anzeigen</Button>}
        <Button type="submit" id={submitId} disabled={busy}>{busy ? "Bitte warten …" : submit}</Button>
      </div>
    </Form>
    {visible && <OnScreenKeyboard targetLabel={field.labels?.[0]?.innerText}
      onPress={value => edit(value)} onBackspace={() => edit("")}
      onClear={() => edit("", true)} onHide={() => setField(null)}
      onEnter={() => setField(null)} />}
  </div>;
}
