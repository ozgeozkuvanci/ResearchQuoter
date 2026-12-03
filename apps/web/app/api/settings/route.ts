import { readFile } from "node:fs/promises";

import { NextResponse } from "next/server";

import { type AppSettings, figureLabelOf, getAnthropicApiKey, languageOf, readAppSettings, writeAppSettings } from "../../../lib/app-settings";
import { isFigureLabel } from "../../../lib/figure-numbers";
import { isLanguage } from "../../../lib/i18n";

export const runtime = "nodejs";

async function settingsStatus(settings: AppSettings) {
  return {
    hasApiKey: (await getAnthropicApiKey()) !== undefined,
    hasUpdateToken: settings.githubUpdateToken !== undefined,
    isDesktop: process.env.RESEARCH_DESKTOP === "1",
    openAtLogin: settings.openAtLogin !== false,
    figureLabel: figureLabelOf(settings),
    language: languageOf(settings),
    updateStatus: await readUpdateStatus()
  };
}

// The desktop shell records the outcome of its latest update check here.
async function readUpdateStatus(): Promise<{ message: string; at: string } | null> {
  const file = process.env.RESEARCH_UPDATE_STATUS_FILE;
  if (file === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
    return typeof parsed === "object" && parsed !== null && "message" in parsed && "at" in parsed && typeof parsed.message === "string" && typeof parsed.at === "string"
      ? { message: parsed.message, at: parsed.at }
      : null;
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(await settingsStatus(await readAppSettings()));
}

// Each text value sent replaces the stored one; an empty string removes it. openAtLogin is a switch.
export async function PUT(request: Request): Promise<NextResponse> {
  const payload: unknown = await request.json().catch(() => undefined);
  const fields = { apiKey: "anthropicApiKey", updateToken: "githubUpdateToken" } as const;
  const openAtLogin = typeof payload === "object" && payload !== null && "openAtLogin" in payload && typeof payload.openAtLogin === "boolean" ? payload.openAtLogin : undefined;
  const figureLabel = typeof payload === "object" && payload !== null && "figureLabel" in payload && isFigureLabel(payload.figureLabel) ? payload.figureLabel : undefined;
  const language = typeof payload === "object" && payload !== null && "language" in payload && isLanguage(payload.language) ? payload.language : undefined;
  if (typeof payload !== "object" || payload === null || (openAtLogin === undefined && figureLabel === undefined && language === undefined && !Object.keys(fields).some((name) => typeof (payload as Record<string, unknown>)[name] === "string"))) {
    return NextResponse.json({ error: "An API key, update token, language or start-up choice is required." }, { status: 400 });
  }
  const settings = await readAppSettings();
  if (openAtLogin !== undefined) settings.openAtLogin = openAtLogin;
  if (figureLabel !== undefined) settings.figureLabel = figureLabel;
  if (language !== undefined) settings.language = language;
  for (const [name, key] of Object.entries(fields)) {
    const value = (payload as Record<string, unknown>)[name];
    if (typeof value !== "string") continue;
    delete settings[key];
    if (value.trim().length > 0) settings[key] = value.trim();
  }
  await writeAppSettings(settings);
  return NextResponse.json(await settingsStatus(settings));
}
