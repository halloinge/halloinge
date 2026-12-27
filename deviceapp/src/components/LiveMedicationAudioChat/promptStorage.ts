import { DEFAULT_BASE_PROMPT } from "./defaultBasePrompt.new";

export const PROMPT_STORAGE_KEY = "liveMedicationAudioChat.basePrompt";
export const PROMPT_CHANGED_EVENT =
  "liveMedicationAudioChat.basePromptChanged";

type PromptChangedDetail = {
  prompt: string;
};

function hasBrowserStorage() {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function normalizeBasePrompt(value: string) {
  return value.trim() ? value : DEFAULT_BASE_PROMPT;
}

export function readStoredBasePrompt() {
  if (!hasBrowserStorage()) {
    return DEFAULT_BASE_PROMPT;
  }

  try {
    const storedPrompt = window.localStorage.getItem(PROMPT_STORAGE_KEY);
    return storedPrompt?.trim() ? storedPrompt : DEFAULT_BASE_PROMPT;
  } catch {
    return DEFAULT_BASE_PROMPT;
  }
}

export function writeStoredBasePrompt(value: string) {
  const nextPrompt = normalizeBasePrompt(value);

  if (!hasBrowserStorage()) {
    return nextPrompt;
  }

  try {
    if (nextPrompt === DEFAULT_BASE_PROMPT) {
      window.localStorage.removeItem(PROMPT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PROMPT_STORAGE_KEY, nextPrompt);
    }

    window.dispatchEvent(
      new CustomEvent<PromptChangedDetail>(PROMPT_CHANGED_EVENT, {
        detail: { prompt: nextPrompt },
      }),
    );
  } catch {
    // ignore local storage failures and keep the in-memory prompt
  }

  return nextPrompt;
}

export function resetStoredBasePrompt() {
  return writeStoredBasePrompt(DEFAULT_BASE_PROMPT);
}

export function subscribeToStoredBasePrompt(
  onChange: (prompt: string) => void,
) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const onPromptChanged = (event: Event) => {
    const detail = (event as CustomEvent<PromptChangedDetail>).detail;
    onChange(detail?.prompt ?? readStoredBasePrompt());
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== PROMPT_STORAGE_KEY) return;
    onChange(event.newValue?.trim() ? event.newValue : DEFAULT_BASE_PROMPT);
  };

  window.addEventListener(PROMPT_CHANGED_EVENT, onPromptChanged);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(PROMPT_CHANGED_EVENT, onPromptChanged);
    window.removeEventListener("storage", onStorage);
  };
}

export { DEFAULT_BASE_PROMPT };
