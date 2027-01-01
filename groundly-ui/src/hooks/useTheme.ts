import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "groundly.theme";
const listeners = new Set<() => void>();

function initialTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "light" || saved === "dark") return saved;
  // With nothing chosen yet, follow the device.
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

let theme: Theme = initialTheme();
document.documentElement.dataset.theme = theme;

function setTheme(next: Theme) {
  theme = next;
  document.documentElement.dataset.theme = next;
  localStorage.setItem(STORAGE_KEY, next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The colour theme, shared by every part of the page that shows or changes it. */
export function useTheme() {
  const current = useSyncExternalStore(subscribe, () => theme);
  return { theme: current, setTheme, toggleTheme: () => setTheme(current === "dark" ? "light" : "dark") };
}
