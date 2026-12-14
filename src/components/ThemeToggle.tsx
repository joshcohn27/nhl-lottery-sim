import { useEffect, useState } from "react";
import {
  applyTheme,
  currentTheme,
  readThemeSetting,
  saveThemeSetting,
  watchSystemTheme,
  type ThemeSetting,
} from "../lib/theme";

/**
 * Sun/moon button in the header. Until it's clicked the site follows the
 * browser's light/dark setting; a click saves the opposite of what's showing.
 * Shows a moon in light mode (click for dark) and a sun in dark mode.
 */
export function ThemeToggle() {
  const [setting, setSetting] = useState<ThemeSetting>(readThemeSetting);
  const [theme, setTheme] = useState(currentTheme);

  // index.html applied the theme before first paint. While no choice is
  // saved, follow the browser if its light/dark setting changes.
  useEffect(() => {
    if (setting !== "system") return;
    return watchSystemTheme(() => {
      applyTheme("system");
      setTheme(currentTheme());
    });
  }, [setting]);

  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      className="site-theme-toggle"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => {
        saveThemeSetting(next);
        applyTheme(next);
        setTheme(next);
        setSetting(next);
      }}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}
