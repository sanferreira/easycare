export const THEME_STORAGE_KEY = "easycare-theme";

export type AppTheme = "light" | "dark";

const PUBLIC_EXACT = new Set([
  "/",
  "/login",
  "/signup",
  "/cadastro",
  "/esqueci-a-senha",
  "/redefinir-senha",
  "/termos",
  "/privacidade",
  "/checkout",
  "/portal",
]);

export function isAuthenticatedAppPath(pathname: string): boolean {
  const path = (pathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  if (PUBLIC_EXACT.has(path)) return false;
  if (path.startsWith("/portal/")) return false;
  if (path.startsWith("/billing")) return false;
  return true;
}

export function readStoredTheme(): AppTheme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyDocumentTheme(theme: AppTheme, enabled: boolean) {
  const root = document.documentElement;
  const useDark = enabled && theme === "dark";
  root.classList.toggle("dark", useDark);
  root.dataset.appTheme = enabled ? theme : "light";
  root.style.colorScheme = useDark ? "dark" : "light";
}

export function persistTheme(theme: AppTheme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore quota / private mode */
  }
}
