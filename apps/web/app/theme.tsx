"use client";

import { useEffect, useState } from "react";

import { readStorage, writeStorage } from "./browser-storage";

// Night mode: warm brown pages with cream text. The choice is kept per computer and applied to
// <html data-theme="night"> (layout.tsx applies it before the first paint so the screen never
// flashes white).
export const themeKey = "research-workspace.theme";

export type Theme = "day" | "night";

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>("day");
  useEffect(() => {
    setTheme(readStorage(themeKey) === "night" ? "night" : "day");
  }, []);
  function toggle(): void {
    const next: Theme = theme === "night" ? "day" : "night";
    setTheme(next);
    writeStorage(themeKey, next);
    if (next === "night") document.documentElement.dataset.theme = "night";
    else delete document.documentElement.dataset.theme;
  }
  return [theme, toggle];
}

export function ThemeButton({ className = "ghost-button" }: { className?: string }) {
  const [theme, toggle] = useTheme();
  return (
    <button className={className} type="button" title={theme === "night" ? "Gündüz moduna geç" : "Gece moduna geç (kahverengi zemin, krem yazı)"} onClick={toggle}>
      {theme === "night" ? "☀ Gündüz" : "🌙 Gece"}
    </button>
  );
}
