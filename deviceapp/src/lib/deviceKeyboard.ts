import { useEffect, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";
import { shortcutForControllerAction } from "./controllerInput";

export type DeviceKey = "back" | "previous" | "next" | "enter";
export type DeviceActions = Partial<Record<DeviceKey, () => void>>;

const bindings = new WeakMap<HTMLElement, DeviceActions>();
const listeners = new Set<() => void>();
let keyboardActive = false;
let controllerActive = false;

// Only the paired device mounts a controller. The keyboard also works on
// setup, downloads and other standalone screens outside the paired wrapper.
export function useControllerNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    controllerActive = true;
    listeners.forEach((notify) => notify());
    return () => {
      controllerActive = false;
      listeners.forEach((notify) => notify());
    };
  }, [enabled]);
}

function setKeyboardActive(active: boolean) {
  if (keyboardActive === active) return;
  keyboardActive = active;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function useKeyboardNavigation() {
  return useSyncExternalStore(
    subscribe,
    () => keyboardActive,
    () => false,
  );
}

export function useDeviceActions(ref: RefObject<HTMLElement | null>, actions: DeviceActions) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    bindings.set(element, actions);
    return () => {
      bindings.delete(element);
    };
  }, [actions, ref]);
}

export function shortcutForKey(key: DeviceKey) {
  return shortcutForControllerAction(key === "enter" ? "select" : key)?.key;
}

export function deviceKey(key: string): DeviceKey | undefined {
  switch (key) {
    case "Menu":
    case "ContextMenu":
    case "BrowserBack":
    case "Escape":
      return "back";
    case "ArrowLeft":
      return "previous";
    case "ArrowRight":
      return "next";
    case "Enter":
    case "Select":
      return "enter";
  }
}

type Target = HTMLElement | SVGElement;
type Editable = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const controls = [
  "button:enabled",
  "a[href]",
  "summary",
  "input:enabled",
  "textarea:enabled",
  "select:enabled",
  '[role="button"][tabindex="0"]',
].join(",");
const editable =
  "input:not([type=checkbox],[type=radio],[type=file],[type=button],[type=submit]),textarea,select";
let current: Target | null = null;

function visible(node: Element) {
  return (
    !node.closest("[hidden], [inert], [aria-hidden=true], [aria-disabled=true]") &&
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === "visible"
  );
}

function activeLayer() {
  const modal = document.activeElement?.closest<HTMLDialogElement>("dialog[open]");
  if (modal) return modal;
  for (const selector of [
    "dialog[open]",
    '[role="alertdialog"]',
    "[data-device-overlay]",
    '[role="dialog"]',
    "[data-device-screen]",
    "[data-example]",
  ]) {
    const layer = Array.from(document.querySelectorAll<HTMLElement>(selector))
      .reverse()
      .find(visible);
    if (layer) return layer;
  }
  return document.body;
}

function available(layer: HTMLElement) {
  return Array.from(layer.querySelectorAll<Target>(controls)).filter(
    (node) => node.tabIndex >= 0 && !node.closest("[data-device-skip]") && visible(node),
  );
}

/** Read only a visible button label, never field contents or a hidden screen. */
export function selectedButtonLabel(): string | null {
  const options = available(activeLayer()).filter((node) =>
    node.matches('button,[role="button"],a[href],summary'),
  );
  const target =
    options.find((node) => node === current) ??
    options.find((node) => node.matches("[aria-pressed=true]")) ??
    options.find((node) => node === document.activeElement);
  if (!target) return null;
  const text = target.getAttribute("aria-label") || target.querySelector("strong")?.innerText ||
    (target instanceof HTMLElement ? target.innerText : "");
  return text.replace(/\s+/g, " ").trim().slice(0, 100) || null;
}

function select(node: Target | null) {
  current?.removeAttribute("data-device-current");
  current = node;
  if (!node) return;
  node.setAttribute("data-device-current", "");
  // Do not open the system keyboard merely by passing over a field.
  if (!node.matches(editable)) node.focus({ preventScroll: true });
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  node.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function shortcut(layer: HTMLElement, key: DeviceKey) {
  for (const node of layer.querySelectorAll<HTMLElement>("[data-device-keys]")) {
    const actions = bindings.get(node);
    if (!actions || !(key in actions)) continue;
    const host = node.hidden ? node.parentElement : node;
    if (host && visible(host)) return actions;
  }
}

function activate(node: Target, event: KeyboardEvent) {
  // Native keyboard activation preserves browser form validation, link
  // navigation and pointer-specific controls, including musical keys.
  if (node.matches(editable)) {
    event.preventDefault();
    node.dispatchEvent(new CustomEvent("device-edit", { bubbles: true }));
    return;
  }
  if (
    event.isTrusted &&
    event.key === "Enter" &&
    event.target === node &&
    node.matches("button,a[href],summary")
  )
    return;
  event.preventDefault();
  const action = node instanceof HTMLElement && bindings.get(node)?.enter;
  if (action) action();
  else if (node instanceof HTMLElement) node.click();
  else node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

export function selectionIndex(index: number, count: number, key: "previous" | "next") {
  return Math.max(0, Math.min(count - 1, index + (key === "next" ? 1 : -1)));
}

function handleDeviceKey(event: KeyboardEvent) {
  if (event.key === "Tab") {
    select(null);
    setKeyboardActive(false);
    return;
  }
  const key = deviceKey(event.key);
  if (
    !key ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  )
    return;

  const layer = activeLayer();
  const focus = document.activeElement;
  const focused = focus && layer.contains(focus) ? focus : null;
  if (
    key !== "back" &&
    focused?.closest("[contenteditable]:not([contenteditable=false]),[role=textbox]")
  )
    return;
  // A real keyboard user who clicked or tabbed into a field keeps caret
  // editing and native form submission. An auto-focused field must not trap
  // the four-button controller.
  if (key !== "back" && focused?.matches(editable) && event.isTrusted && !keyboardActive) return;
  if (event.repeat && (key === "enter" || key === "back")) {
    event.preventDefault();
    return;
  }

  if (
    key === "enter" &&
    event.isTrusted &&
    event.key === "Enter" &&
    !keyboardActive &&
    focused?.matches("button:focus-visible,a[href]:focus-visible,summary:focus-visible")
  )
    return;

  if (key === "back") {
    const actions = shortcut(layer, key);
    if (actions) {
      event.preventDefault();
      select(null);
      setKeyboardActive(true);
      actions.back?.();
    } else if (layer instanceof HTMLDialogElement && (!event.isTrusted || event.key !== "Escape")) {
      event.preventDefault();
      if (layer.dispatchEvent(new Event("cancel", { cancelable: true }))) layer.close();
    } else if (layer.matches('[role="alertdialog"],[data-device-overlay]')) {
      // A mandatory notification consumes Back without acknowledging it.
      event.preventDefault();
    }
    return;
  }

  const options = available(layer);
  const selected = current && options.includes(current) ? current : null;
  // Focus navigation (transport, form, tool palette) takes precedence over
  // the default Enter action after a different control has been selected.
  if (key === "enter" && selected) {
    activate(selected, event);
    return;
  }
  // A page with only a navigation bar has no separate primary action.
  // Never pick the remaining "previous" button at the end of a sequence.
  if (
    key === "enter" &&
    options.length &&
    options.every((node) => node.closest("[data-slot=bottom-bar]")) &&
    !shortcut(layer, "enter")
  ) {
    const next = shortcut(layer, "next");
    if (next) {
      event.preventDefault();
      setKeyboardActive(true);
      next.next?.();
      return;
    }
  }
  const actions = shortcut(layer, key);
  if (actions) {
    event.preventDefault();
    select(null);
    setKeyboardActive(true);
    actions[key]?.();
    return;
  }
  if (!options.length) return;
  const target =
    selected ??
    options.find((node) => node === focused) ??
    options.find((node) => node.matches("[aria-pressed=true],[data-device-default]")) ??
    options[0];
  setKeyboardActive(true);
  if (key === "enter") {
    if (target === focused || options.length === 1 || target.hasAttribute("data-device-default")) {
      activate(target, event);
    } else {
      event.preventDefault();
      select(target);
    }
    return;
  }
  event.preventDefault();
  select(options[selectionIndex(options.indexOf(target), options.length, key)]);
}

// A newly opened choice screen needs a visible start point even before
// the controller sends its first arrow. Explicit selections own their focus.
function useInitialDeviceSelection() {
  const enabled = useSyncExternalStore(
    subscribe,
    () => keyboardActive || controllerActive,
    () => false,
  );
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const layer = activeLayer();
      if (shortcut(layer, "next") || shortcut(layer, "previous")) {
        select(null);
        return;
      }
      if (current && layer.contains(current) && visible(current) && !current.matches(":disabled"))
        return;
      select(null);
      const primary = shortcut(layer, "enter");
      if (primary && !primary.enter) return;
      const options = available(layer);
      const initial =
        options.find((node) => node === document.activeElement) ??
        options.find(
          (node) => node.dataset.deviceKeys === "enter" || node.hasAttribute("data-device-default"),
        ) ??
        options.find((node) => node.matches("[aria-pressed=true]")) ??
        options[0];
      if (initial && (keyboardActive || !initial.matches(editable))) select(initial);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["hidden", "inert", "aria-hidden", "disabled", "open"],
    });
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      select(null);
    };
  }, [enabled]);
}

export type DeviceField = Editable;

export function focusDeviceControl(node: HTMLElement) {
  if (node.matches(":disabled") || !activeLayer().contains(node) || !visible(node)) return;
  if (keyboardActive || controllerActive) select(node);
  else if (!node.matches(editable)) {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }
}

// One listener for the active screen. Never dispatch into a covered app.
export function useDeviceKeyboard() {
  useInitialDeviceSelection();
  useEffect(() => {
    const onPointer = () => {
      select(null);
      setKeyboardActive(false);
    };
    const unsubscribe = window.avatarmedikiShell?.onNavigationKey?.((key) => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }),
      );
    });
    window.addEventListener("keydown", handleDeviceKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      unsubscribe?.();
      window.removeEventListener("keydown", handleDeviceKey);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}
