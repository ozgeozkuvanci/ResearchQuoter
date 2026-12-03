"use client";

import type { ReactNode } from "react";

import { type Language, setLanguage } from "../lib/i18n";

// Sets the chosen language before any of the page renders, on the server and in the window alike.
export function LanguageProvider({ language, children }: { language: Language; children: ReactNode }) {
  setLanguage(language);
  return <>{children}</>;
}
