/**
 * Light/dark theme. "system" (the default) follows the browser's
 * prefers-color-scheme; "light" and "dark" are saved choices.
 *
 * The resolved theme is written to <html data-theme="light|dark">, which
 * tokens.css keys its dark palette off. index.html runs the same logic inline
 * before first paint so the page never flashes the wrong theme - keep the
 * storage key and rules there in step with this file.
 */
export type ThemeSetting = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "nhl-mock-theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function readThemeSetting(): ThemeSetting {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Storage blocked (private mode etc.): fall back to the browser setting.
  }
  return "system";
}

export function saveThemeSetting(setting: ThemeSetting): void {
  try {
    if (setting === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, setting);
  } catch {
    // Storage blocked: the choice still applies for this visit.
  }
}

export function resolveTheme(setting: ThemeSetting, systemPrefersDark: boolean): "light" | "dark" {
  if (setting === "system") return systemPrefersDark ? "dark" : "light";
  return setting;
}

export function applyTheme(setting: ThemeSetting): void {
  const prefersDark = window.matchMedia(DARK_QUERY).matches;
  document.documentElement.dataset.theme = resolveTheme(setting, prefersDark);
}

/** The theme currently on the page, as set by applyTheme or index.html. */
export function currentTheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Re-applies the theme when the browser setting changes. Returns an unsubscribe. */
export function watchSystemTheme(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
