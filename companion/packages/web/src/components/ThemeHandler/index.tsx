import React, { useEffect } from "react";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Capacitor } from "@capacitor/core";
import { useTheme } from "ui/Theme";
import { SafeArea } from "capacitor-plugin-safe-area";

export default function ThemeHandler({
  safeAreaDebug = false,
}: {
  safeAreaDebug?: boolean;
}) {
  const { actualTheme } = useTheme();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.setStyle({ style: actualTheme === "dark" ? Style.Dark : Style.Light });
  }, [actualTheme]);

  useEffect(() => {
    const style = document.documentElement.style;
    if (safeAreaDebug) {
      style.setProperty("--safe-area-inset-top", "50px");
      style.setProperty("--safe-area-inset-bottom", "50px");
      return () => {
        style.removeProperty("--safe-area-inset-top");
        style.removeProperty("--safe-area-inset-bottom");
      };
    }
    if (Capacitor.getPlatform() !== "android") return;

    let disposed = false;
    const applyInsets = ({ insets }: Awaited<ReturnType<typeof SafeArea.getSafeAreaInsets>>) => {
      if (disposed) return;
      for (const [key, value] of Object.entries(insets)) {
        style.setProperty(`--safe-area-inset-${key}`, `${value}px`);
      }
    };
    void SafeArea.getSafeAreaInsets().then(applyInsets);
    const listener = SafeArea.addListener("safeAreaChanged", applyInsets);
    return () => {
      disposed = true;
      void listener.then((handle) => handle.remove());
    };
  }, [safeAreaDebug]);

  return safeAreaDebug ? (
    <>
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          minHeight: 0,
          height: "var(--safe-area-inset-top)",
          background: "rgba(255, 0, 0, 0.4)",
          pointerEvents: "none",
          zIndex: 9999,
        }}
      />
      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          minHeight: 0,
          height: "var(--safe-area-inset-bottom)",
          background: "rgba(255, 0, 0, 0.4)",
          pointerEvents: "none",
          zIndex: 9999,
        }}
      />
    </>
  ) : null;
}
