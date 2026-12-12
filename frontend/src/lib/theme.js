export const THEME_STORAGE_KEY = "educore-theme";

export function getStoredTheme() {
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return null;
}

export function getPreferredTheme() {
  if (typeof matchMedia === "function") {
    const media = matchMedia("(prefers-color-scheme: dark)");
    if (media?.matches) return "dark";
  }
  return "light";
}

export function applyTheme(theme) {
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

export function setTheme(theme) {
  if (theme === "light" || theme === "dark") {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } else {
    localStorage.removeItem(THEME_STORAGE_KEY);
  }
  applyTheme(theme);
}
