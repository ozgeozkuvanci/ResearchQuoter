import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type FigureLabel, isFigureLabel } from "./figure-numbers";
import { defaultLanguage, isLanguage, type Language } from "./i18n";

// Local, per-computer settings. The desktop shell points RESEARCH_SETTINGS_FILE into the user's
// application-data folder; development falls back to a git-ignored file next to the local assets.
export interface AppSettings {
  anthropicApiKey?: string;
  // Read by the desktop shell to download updates from the private releases repository.
  githubUpdateToken?: string;
  // Read by the desktop shell: whether it starts when Windows starts. Missing means yes.
  openAtLogin?: boolean;
  // The word before picture numbers in captions ("Şekil 1.2" or "Figure 1.2"). Missing follows the language.
  figureLabel?: string;
  // The program's language ("en" or "tr"). Missing means English.
  language?: string;
  // Set once the first-start sample project has been offered (see sample-project.ts).
  sampleProjectOffered?: boolean;
}

function settingsPath(): string {
  return process.env.RESEARCH_SETTINGS_FILE ?? join(/* turbopackIgnore: true */ process.cwd(), "../../.local-settings.json");
}

export async function readAppSettings(): Promise<AppSettings> {
  try {
    const parsed: unknown = JSON.parse(await readFile(settingsPath(), "utf8"));
    return typeof parsed === "object" && parsed !== null ? parsed as AppSettings : {};
  } catch {
    return {};
  }
}

export async function writeAppSettings(settings: AppSettings): Promise<void> {
  const path = settingsPath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(settings, null, 2), { encoding: "utf8", mode: 0o600 });
}

export async function getAnthropicApiKey(): Promise<string | undefined> {
  return (await readAppSettings()).anthropicApiKey ?? process.env.ANTHROPIC_API_KEY;
}

export async function readAppLanguage(): Promise<Language> {
  return languageOf(await readAppSettings());
}

export function languageOf(settings: AppSettings): Language {
  return isLanguage(settings.language) ? settings.language : defaultLanguage;
}

// Captions follow the program's language until a label is chosen in Settings.
export function figureLabelOf(settings: AppSettings): FigureLabel {
  if (isFigureLabel(settings.figureLabel)) return settings.figureLabel;
  return languageOf(settings) === "tr" ? "Şekil" : "Figure";
}
