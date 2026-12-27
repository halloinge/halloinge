import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Trans } from "react-i18next";
import { useMediaQuery } from "./useMediaQuery";
import { Button, InlineLoading } from "./Primitives";
import "./platform.scss";

export function capitalizeFirstLetter(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function pickValues<T extends object, K extends keyof T>(
  value: T,
  ...keys: K[]
): Pick<T, K> {
  const picked = {} as Pick<T, K>;
  for (const key of keys) {
    if (Object.hasOwn(value, key)) picked[key] = value[key];
  }
  return picked;
}

export const useIsDesktop = () => useMediaQuery("(min-width: 992px)");
export const useIsPrint = () => useMediaQuery("print");

function subscribeToVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

export function useVisibility() {
  return useSyncExternalStore(
    subscribeToVisibility,
    () => !document.hidden,
    () => true
  );
}

export function scrollToTop(position = 0) {
  // Forms can scroll within the detail pane or with the whole document.
  const form = document.getElementById("settings-form");
  for (let node = form; node; node = node.parentElement) {
    if (node.scrollTop) node.scrollTop = position;
  }
  window.scrollTo(0, position);
}

type LoadingState = {
  isVisible: boolean;
  title?: React.ReactNode;
  message?: React.ReactNode;
};
type LoadingContextValue = {
  setLoadingWithResetState: React.Dispatch<React.SetStateAction<LoadingState>>;
};
const LoadingContext = createContext<LoadingContextValue | null>(null);
const hidden = { isVisible: false };

export const defaultLoadingWithResetText = {
  title: "Hallo Inge",
  message: <Trans>Loading content...</Trans>,
};

export function useLoadingWithResetContext() {
  const value = useContext(LoadingContext);
  if (!value) throw new Error("Missing LoadingWithResetProvider");
  return value;
}

export function useSyncLoadingWithResetState({
  isVisible,
  title,
  message,
  setLoadingWithResetState,
}: LoadingState & LoadingContextValue) {
  useEffect(() => {
    if (!isVisible) return;
    setLoadingWithResetState({ isVisible, title, message });
    return () => setLoadingWithResetState(hidden);
  }, [isVisible, title, message, setLoadingWithResetState]);
}

type LoadingOptions = {
  resetDelayMs?: number;
  resetLabel?: React.ReactNode;
  appVersion?: React.ReactNode;
  onLogout?: () => void | Promise<void>;
  logoutPath?: string;
};

function LoadingScreen({
  title,
  message,
  resetDelayMs = 10_000,
  resetLabel,
  appVersion,
  onLogout,
  logoutPath = "/logout",
}: LoadingState & LoadingOptions) {
  const [canReset, setCanReset] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCanReset(true), resetDelayMs);
    return () => window.clearTimeout(timer);
  }, [resetDelayMs]);

  async function reset() {
    setCanReset(false);
    try {
      localStorage.removeItem("avatarmediki.selectedBackend");
      localStorage.removeItem("memo.videoCall.mediaPreferences.v1");
    } catch {
      // Private browsing may block storage. Logout should still be possible.
    }
    if (onLogout) {
      try {
        await onLogout();
        return;
      } catch {
        // A failed client logout can still be retried on the logout route.
      }
    }
    window.location.replace(logoutPath);
  }

  return (
    <div className="companion-loading">
      <InlineLoading
        stacked
        description={<><strong>{title}</strong>{message}</>}
      />
      {canReset && (
        <>
          <Button kind="secondary" onClick={reset}>
            {resetLabel ?? <Trans>Reset</Trans>}
          </Button>
          {appVersion && <small>{appVersion}</small>}
        </>
      )}
    </div>
  );
}

export function LoadingWithResetProvider({
  children,
  ...options
}: React.PropsWithChildren<LoadingOptions>) {
  const [state, setLoadingWithResetState] = useState<LoadingState>(hidden);
  const context = useMemo(() => ({ setLoadingWithResetState }), []);
  return (
    <LoadingContext.Provider value={context}>
      {children}
      {state.isVisible && <LoadingScreen {...state} {...options} />}
    </LoadingContext.Provider>
  );
}

type RefreshProps = React.PropsWithChildren<{
  className?: string;
  onRefresh?: () => void | Promise<void>;
}>;

export function PullToRefresh({
  children,
  className,
  onRefresh,
}: RefreshProps) {
  const start = useRef<React.Touch | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  function begin(event: React.TouchEvent) {
    start.current = null;
    if (refreshing || !onRefresh || event.touches.length !== 1) return;
    let node = event.target as HTMLElement | null;
    while (node) {
      if (node.scrollTop > 0) return;
      node = node.parentElement;
    }
    start.current = event.touches[0];
  }

  async function finish(event: React.TouchEvent) {
    const origin = start.current;
    start.current = null;
    if (!origin || !onRefresh || event.touches.length) return;
    const touch = event.changedTouches[0];
    const distance = touch.clientY - origin.clientY;
    if (
      distance < 90 ||
      Math.abs(touch.clientX - origin.clientX) > distance / 2
    )
      return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      className={className}
      aria-busy={refreshing}
      onTouchStart={begin}
      onTouchEnd={finish}
      onTouchCancel={() => {
        start.current = null;
      }}
    >
      {refreshing && (
        <InlineLoading stacked description={<Trans>Refreshing...</Trans>} />
      )}
      {children}
    </div>
  );
}
