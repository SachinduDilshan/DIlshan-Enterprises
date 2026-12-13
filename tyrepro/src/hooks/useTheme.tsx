"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
} from "react";

export type Theme = "light" | "dark" | "system";
export const THEME_KEY = "app-theme";

interface ThemeContextValue {
  theme: Theme;
  resolved: "light" | "dark";
  setTheme: (theme: Theme) => void;
  mounted: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  resolved: "light",
  setTheme: () => {},
  mounted: false,
});

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

function apply(resolved: "light" | "dark") {
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  const [resolved, setResolved] = useState<"light" | "dark">("light");
  const [mounted, setMounted] = useState(false);

  // Read the saved choice once the page is in the browser
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (isTheme(saved)) setThemeState(saved);
    } catch {
      // Storage can be blocked. The app then stays on light.
    }
    setMounted(true);
  }, []);

  // Apply the theme, and follow the device setting when the choice is System
  useEffect(() => {
    if (!mounted) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    function update() {
      const next = theme === "system" ? (media.matches ? "dark" : "light") : theme;
      setResolved(next);
      apply(next);
    }
    update();

    if (theme !== "system") return;
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme, mounted]);

  // Keep two open tabs in step
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === THEME_KEY && isTheme(e.newValue)) setThemeState(e.newValue);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  }, []);

  const value = useMemo(
    () => ({ theme, resolved, setTheme, mounted }),
    [theme, resolved, setTheme, mounted]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}