import { useSyncExternalStore } from "react";

export type KeyboardMode = "web" | "system";
export type KeyboardPreference = KeyboardMode | "auto";
const KEY = "omat-keyboard-mode";
const listeners = new Set<() => void>();
let preference: KeyboardPreference = "auto";
let ready = false;
let changing = false;
let initialization: Promise<void> | undefined;
const notify = () => listeners.forEach(listener => listener());

export function resolveKeyboardMode(value: KeyboardPreference, native: boolean, userAgent: string): KeyboardMode {
  return value === "auto" ? (native || /android/i.test(userAgent) ? "system" : "web") : value;
}
export function validKeyboardPreference(value: unknown): value is KeyboardPreference {
  return value === "auto" || value === "web" || value === "system";
}
function mode(): KeyboardMode {
  return resolveKeyboardMode(preference, Boolean(window.avatarmedikiShell?.keyboard || window.AvatarMediKiAndroid), navigator.userAgent);
}
export function initializeKeyboardMode() {
  return initialization ??= (async () => {
    const native = window.avatarmedikiShell?.keyboard;
    if (native) {
      const value = await native.getPreference();
      if (validKeyboardPreference(value)) preference = value;
    } else {
      try {
        const value = window.localStorage.getItem(KEY);
        if (validKeyboardPreference(value)) preference = value;
      } catch { /* Default remains usable without storage. */ }
    }
    ready = true;
    notify();
  })();
}
export async function setKeyboardPreference(value: string) {
  if (!validKeyboardPreference(value) || changing) throw new Error("Ungültige Tastaturauswahl.");
  const previous = preference;
  changing = true;
  notify(); // Unmount web keys before enabling the native keyboard.
  try {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await window.avatarmedikiShell?.keyboard?.setPreference(value);
    if (!window.avatarmedikiShell?.keyboard) window.localStorage.setItem(KEY, value);
    preference = value;
  } catch (error) {
    preference = previous;
    throw error;
  } finally {
    changing = false;
    notify();
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useKeyboardMode() {
  // A primitive snapshot avoids a new object on every external-store read.
  useSyncExternalStore(subscribe, () => `${preference}:${ready}:${changing}`, () => "auto:false:false");
  const activeMode = mode();
  return { preference, mode: activeMode, changing, webKeyboard: ready && !changing && activeMode === "web",
    inputMode: activeMode === "web" ? "none" as const : undefined };
}
