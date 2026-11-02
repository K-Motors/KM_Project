// UI theme: follows the system by default, or forced to light/dark.
// The choice is a per-browser preference, not project data, so it lives in localStorage.
import { useState } from 'react';

export type Theme = 'auto' | 'light' | 'dark';

const STORAGE_KEY = 'km-project.theme';

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem(STORAGE_KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    // Storage unavailable (private mode, blocked site data): fall back to auto.
  }
  return 'auto';
}

/** "auto" removes the attribute so the CSS prefers-color-scheme rule applies. */
export function applyTheme(theme: Theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState(loadTheme);
  const update = (t: Theme) => {
    setTheme(t);
    applyTheme(t);
    try {
      localStorage.setItem(STORAGE_KEY, t);
    } catch {
      // Not persisted; the theme still applies for this session.
    }
  };
  return [theme, update];
}
