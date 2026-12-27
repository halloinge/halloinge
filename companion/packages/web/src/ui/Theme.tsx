import React, { createContext, useContext, useEffect, useState } from "react";
import { useMediaQuery } from "./useMediaQuery";

type Mode = "light" | "dark" | "auto";
type Theme = {
  theme: Mode;
  actualTheme: Exclude<Mode, "auto">;
  setTheme: (theme: Mode) => void;
};

const key = "companion.appearance";
const isMode = (mode: unknown): mode is Mode =>
  mode === "auto" || mode === "dark" || mode === "light";
const ThemeContext = createContext<Theme>({
  theme: "auto",
  actualTheme: "light",
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: React.PropsWithChildren) {
  const dark = useMediaQuery("(prefers-color-scheme: dark)");
  const [theme, setMode] = useState<Mode>(() => {
    const saved = localStorage.getItem(key);
    return isMode(saved) ? saved : "auto";
  });
  const actualTheme = theme === "auto" ? (dark ? "dark" : "light") : theme;
  useEffect(() => {
    document.documentElement.dataset.theme = actualTheme;
    const color = getComputedStyle(document.documentElement).getPropertyValue(
      "--surface"
    );
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", color.trim());
  }, [actualTheme]);

  const setTheme = React.useCallback((mode: Mode) => {
    if (!isMode(mode)) return;
    localStorage.setItem(key, mode);
    setMode(mode);
  }, []);
  return (
    <ThemeContext.Provider value={{ theme, actualTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}
