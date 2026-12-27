import { useKeyboardNavigation } from "@/lib/deviceKeyboard";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { useEffect, useRef, useState } from "react";
import OnScreenKeyboard from "../../OnScreenKeyboard";
import {
  readStoredBasePrompt,
  resetStoredBasePrompt,
  subscribeToStoredBasePrompt,
  writeStoredBasePrompt,
} from "../../../LiveMedicationAudioChat/promptStorage";
import { type StatusState } from "../../settingsConfig";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";
import { Button, Callout, TextArea } from "@/components/DeviceUI";

export default function SettingsBasePromptPage() {
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const promptSelectionRef = useRef<{ start: number; end: number } | null>(
    null,
  );
  const [promptDraft, setPromptDraft] = useState("");
  const [savedPrompt, setSavedPrompt] = useState("");
  const [promptStatus, setPromptStatus] = useState<StatusState>({
    kind: "idle",
    message: "",
  });
  const { webKeyboard, inputMode } = useKeyboardMode();
  const [keyboardRequested, setKeyboardVisible] = useState(false);
  const keyboardVisible = !useKeyboardNavigation() && webKeyboard && keyboardRequested;
  const promptHasChanges = promptDraft !== savedPrompt;

  const rememberPromptSelection = (control: HTMLTextAreaElement) => {
    promptInputRef.current = control;
    promptSelectionRef.current = {
      start: control.selectionStart,
      end: control.selectionEnd,
    };
  };

  const promptSelection = () => {
    const fallback = promptDraft.length;
    const control = promptInputRef.current;
    const source =
      control && document.activeElement === control
        ? { start: control.selectionStart, end: control.selectionEnd }
        : promptSelectionRef.current || { start: fallback, end: fallback };
    const start = Math.min(Math.max(source.start, 0), promptDraft.length);
    const end = Math.min(Math.max(source.end, 0), promptDraft.length);

    return {
      start: Math.min(start, end),
      end: Math.max(start, end),
    };
  };

  const restorePromptSelection = (position: number) => {
    promptSelectionRef.current = { start: position, end: position };
    window.requestAnimationFrame(() => {
      const control = promptInputRef.current;
      if (!control) return;
      control.focus({ preventScroll: true });
      control.setSelectionRange(position, position);
    });
  };

  const appendKeyboardValue = (value: string) => {
    if (!value) return;
    const { start, end } = promptSelection();
    setPromptDraft(
      (current) => `${current.slice(0, start)}${value}${current.slice(end)}`,
    );
    restorePromptSelection(start + value.length);
    setPromptStatus({ kind: "idle", message: "" });
  };

  const removeKeyboardValue = () => {
    const { start, end } = promptSelection();
    if (start === 0 && end === 0) return;
    const deleteStart = start === end ? start - 1 : start;
    setPromptDraft(
      (current) => `${current.slice(0, deleteStart)}${current.slice(end)}`,
    );
    restorePromptSelection(deleteStart);
    setPromptStatus({ kind: "idle", message: "" });
  };

  const clearKeyboardValue = () => {
    setPromptDraft("");
    restorePromptSelection(0);
    setPromptStatus({ kind: "idle", message: "" });
  };

  const savePrompt = () => {
    const nextPrompt = writeStoredBasePrompt(promptDraft);
    setSavedPrompt(nextPrompt);
    setPromptDraft(nextPrompt);
    setPromptStatus({
      kind: "success",
      message: "Baseprompt gespeichert.",
    });
  };

  const resetPrompt = () => {
    const nextPrompt = resetStoredBasePrompt();
    setSavedPrompt(nextPrompt);
    setPromptDraft(nextPrompt);
    setPromptStatus({
      kind: "success",
      message: "Baseprompt zurückgesetzt.",
    });
  };

  useEffect(() => {
    const storedPrompt = readStoredBasePrompt();
    setSavedPrompt(storedPrompt);
    setPromptDraft(storedPrompt);

    return subscribeToStoredBasePrompt((nextPrompt) => {
      setSavedPrompt(nextPrompt);
      setPromptDraft(nextPrompt);
    });
  }, [setPromptDraft, setSavedPrompt]);

  return (
    <div className={keyboardVisible ? styles.pageWithKeyboard : undefined}>
      <SettingsPagePanel
        headingId="prompt-heading"
        eyebrow="Prompts anpassen"
        title="Baseprompt"
        actions={
          <>
            <Button
              type="button"
              kind="secondary"
              onClick={resetPrompt}
            >
              Zurücksetzen
            </Button>
            <Button
              type="button"
              onClick={savePrompt}
              disabled={!promptHasChanges}
            >
              Speichern
            </Button>
          </>
        }
      >
        {promptStatus.message ? (
          <Callout kind={promptStatus.kind === "error" ? "warning" : "info"}>
            {promptStatus.message}
          </Callout>
        ) : null}

        <TextArea
          inputMode={inputMode}
          ref={promptInputRef}
          labelText="Baseprompt"
          value={promptDraft}
          className={styles.textArea}
          onChange={(event) => {
            setPromptDraft(event.target.value);
            rememberPromptSelection(event.currentTarget);
            setPromptStatus({ kind: "idle", message: "" });
          }}
          onClick={(event) => rememberPromptSelection(event.currentTarget)}
          onFocus={(event) => {
            setKeyboardVisible(true);
            rememberPromptSelection(event.currentTarget);
          }}
          onKeyUp={(event) => rememberPromptSelection(event.currentTarget)}
          onSelect={(event) => rememberPromptSelection(event.currentTarget)}
          spellCheck={false}
        />
      </SettingsPagePanel>

      {keyboardVisible ? (
        <OnScreenKeyboard
          targetLabel="Baseprompt"
          allowNewLine
          onPress={appendKeyboardValue}
          onBackspace={removeKeyboardValue}
          onClear={clearKeyboardValue}
          onHide={() => setKeyboardVisible(false)}
        />
      ) : null}
    </div>
  );
}
