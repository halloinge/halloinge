import { flushSync } from "react-dom";
import { prefersReducedMotion } from "@/lib/useReducedMotion";

let activeTransition: ViewTransition | null = null;
let navigationVersion = 0;

export function stopHomeMenuAnimation() {
  activeTransition?.skipTransition();
}

export function transitionHomeMenu(
  fromPath: string,
  toPath: string,
  update: () => void,
) {
  const version = ++navigationVersion;
  const from = fromPath.replace(/\/+$/, "") || "/";
  const to = toPath.replace(/\/+$/, "") || "/";
  const opening = from === "/" && to === "/menu";
  const closing = from === "/menu" && to === "/";

  activeTransition?.skipTransition();
  activeTransition = null;
  delete document.documentElement.dataset.menuTransition;

  if (
    (!opening && !closing) ||
    typeof document.startViewTransition !== "function" ||
    prefersReducedMotion()
  ) {
    update();
    return;
  }

  document.documentElement.dataset.menuTransition = opening ? "open" : "close";
  const transition = document.startViewTransition(() => {
    // A newer navigation must win even if an earlier snapshot is still pending.
    if (version === navigationVersion) flushSync(update);
  });
  activeTransition = transition;

  const cleanup = () => {
    if (activeTransition !== transition) return;
    activeTransition = null;
    delete document.documentElement.dataset.menuTransition;
  };
  void transition.finished.then(cleanup, cleanup);
}
