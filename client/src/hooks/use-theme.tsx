import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import {
  applyDocumentTheme,
  persistTheme,
  readStoredTheme,
  isAuthenticatedAppPath,
  type AppTheme,
} from "@/lib/theme";

type ThemeContextValue = {
  theme: AppTheme;
  isDark: boolean;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [theme, setThemeState] = useState<AppTheme>(() => readStoredTheme());
  const enabled = isAuthenticatedAppPath(location);

  useEffect(() => {
    applyDocumentTheme(theme, enabled);
  }, [theme, enabled]);

  const setTheme = useCallback((next: AppTheme) => {
    persistTheme(next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const value = useMemo(
    () => ({ theme, isDark: enabled && theme === "dark", setTheme, toggleTheme }),
    [enabled, setTheme, theme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme precisa estar dentro de ThemeProvider");
  }
  return ctx;
}
