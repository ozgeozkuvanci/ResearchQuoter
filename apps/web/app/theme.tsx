"use client";

import { useEffect, useRef, useState } from "react";

import { appearanceCssKey, appearanceKey, appearanceProperties, appearanceStyle, defaultAppearance, isNightPage, nightAppearance, pageColors, paperDefault, pageHex, readAppearance, shadeRange, textColors, textHex, type Appearance } from "../lib/theme-tone";
import { t } from "../lib/i18n";
import { readStorage, writeStorage } from "./browser-storage";

// Before page colours existed, night mode was a plain on/off.
const legacyThemeKey = "research-workspace.theme";
// The light page to go back to when night mode is turned off.
const lastLightKey = "research-workspace.appearance-light";

function storedAppearance(): Appearance {
  const raw = readStorage(appearanceKey);
  if (raw !== null) {
    try {
      return readAppearance(JSON.parse(raw));
    } catch {
      // Fall through to the defaults.
    }
  }
  return readStorage(legacyThemeKey) === "night" ? nightAppearance : defaultAppearance;
}

function applyAppearance(appearance: Appearance): void {
  const { night, paper, variables } = appearanceStyle(appearance);
  const tinted = !night && appearance.page !== "beyaz";
  const root = document.documentElement;
  for (const name of appearanceProperties) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
  if (night) root.dataset.theme = "night";
  else delete root.dataset.theme;
  if (tinted) root.dataset.tinted = "";
  else delete root.dataset.tinted;
  if (paper) root.dataset.paper = "";
  else delete root.dataset.paper;
  writeStorage(appearanceKey, JSON.stringify(appearance));
  writeStorage(appearanceCssKey, JSON.stringify({ night, tinted, paper, variables }));
  writeStorage(legacyThemeKey, night ? "night" : "day");
}

// Several toolbars can show the control; they stay in step through this event.
const changeEvent = "research-workspace:appearance";

function useAppearance(): [Appearance, (next: Appearance) => void] {
  const [appearance, setAppearance] = useState<Appearance>(defaultAppearance);
  useEffect(() => {
    setAppearance(storedAppearance());
    const sync = () => setAppearance(storedAppearance());
    window.addEventListener(changeEvent, sync);
    return () => window.removeEventListener(changeEvent, sync);
  }, []);
  function change(next: Appearance): void {
    const clean = readAppearance(next);
    setAppearance(clean);
    applyAppearance(clean);
    if (!isNightPage(clean.page, clean.pageShade)) writeStorage(lastLightKey, JSON.stringify(clean));
    window.dispatchEvent(new Event(changeEvent));
  }
  return [appearance, change];
}

export function ThemeButton({ className = "ghost-button" }: { className?: string }) {
  const [appearance, change] = useAppearance();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const night = isNightPage(appearance.page, appearance.pageShade);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function toggleNight(): void {
    if (!night) {
      change({ ...nightAppearance, paper: appearance.paper });
      return;
    }
    let light = defaultAppearance;
    try {
      light = readAppearance(JSON.parse(readStorage(lastLightKey) ?? "null"));
    } catch {
      // Back to white.
    }
    change({ ...(isNightPage(light.page, light.pageShade) ? defaultAppearance : light), paper: appearance.paper });
  }

  const [pageMin, pageMax] = shadeRange(pageHex(appearance.page));
  const [textMin, textMax] = shadeRange(textHex(night, appearance.text));

  return (
    <div className="appearance-control" ref={wrapper}>
      <button className={className} type="button" title={night ? t("Gündüz moduna geç") : t("Gece moduna geç (kahverengi zemin, krem yazı)")} onClick={toggleNight}>
        {night ? t("☀ Gündüz") : t("🌙 Gece")}
      </button>
      <button className={className} type="button" title={t("Zemin ve yazı rengi")} aria-expanded={open} onClick={() => setOpen(!open)}>
        🎨
      </button>
      {open && (
        <div className="appearance-panel" role="dialog" aria-label={t("Zemin ve yazı rengi")}>
          <p className="appearance-heading">{t("Zemin rengi")}</p>
          <div className="appearance-swatches">
            {pageColors.map((color) => (
              <button
                key={color.id}
                type="button"
                className="appearance-swatch"
                title={t(color.name)}
                aria-label={t(color.name)}
                aria-pressed={appearance.page === color.id}
                style={{ background: color.hex }}
                onClick={() => change({ ...appearance, page: color.id, pageShade: 0 })}
              />
            ))}
          </div>
          <label className="appearance-slider">
            <span>{t("Koyu")}</span>
            <input type="range" min={pageMin} max={pageMax} step={1} value={appearance.pageShade} disabled={pageMin === pageMax} onChange={(event) => change({ ...appearance, pageShade: Number(event.target.value) })} />
            <span>{t("Açık")}</span>
          </label>

          <label className="appearance-check">
            <input type="checkbox" checked={appearance.paper > 0} onChange={(event) => change({ ...appearance, paper: event.target.checked ? paperDefault : 0 })} />
            {t("Kâğıt dokusu")}
          </label>
          {appearance.paper > 0 ? (
            <label className="appearance-slider">
              <span>{t("Hafif")}</span>
              <input type="range" min={1} max={10} step={1} value={appearance.paper} onChange={(event) => change({ ...appearance, paper: Number(event.target.value) })} />
              <span>{t("Belirgin")}</span>
            </label>
          ) : null}

          <p className="appearance-heading">{t("Yazı rengi")}</p>
          <div className="appearance-swatches">
            <button type="button" className="appearance-swatch auto" title={t("Otomatik (zemine göre)")} aria-label={t("Otomatik")} aria-pressed={appearance.text === "auto"} onClick={() => change({ ...appearance, text: "auto", textShade: 0 })}>
              A
            </button>
            {textColors.map((color) => (
              <button
                key={color.id}
                type="button"
                className="appearance-swatch"
                title={t(color.name)}
                aria-label={t(color.name)}
                aria-pressed={appearance.text === color.id}
                style={{ background: color.hex }}
                onClick={() => change({ ...appearance, text: color.id, textShade: 0 })}
              />
            ))}
          </div>
          <label className="appearance-slider">
            <span>{t("Koyu")}</span>
            <input type="range" min={textMin} max={textMax} step={1} value={appearance.textShade} disabled={textMin === textMax} onChange={(event) => change({ ...appearance, textShade: Number(event.target.value) })} />
            <span>{t("Açık")}</span>
          </label>

          <button className="ghost-button appearance-reset" type="button" onClick={() => change(night ? nightAppearance : defaultAppearance)}>
            {t("Varsayılana dön")}
          </button>
        </div>
      )}
    </div>
  );
}
