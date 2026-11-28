export type Theme = "dark" | "light";

const key = "lab:theme";

export function restoreTheme() {
  try {
    document.documentElement.dataset.theme = localStorage.getItem(key) === "light" ? "light" : "dark";
  } catch {
    // The default palette is dark if browser storage is unavailable.
  }
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(key, theme);
  } catch {
    // The current page still switches themes without storage.
  }
}
