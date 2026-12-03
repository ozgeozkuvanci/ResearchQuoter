import type { Metadata } from "next";
import type { ReactNode } from "react";

import { readAppLanguage } from "../lib/app-settings";
import { appearanceBootScript } from "../lib/theme-tone";
import { LanguageProvider } from "./language";
import "./styles.css";

// The language is read from this computer's settings on every load, so a change shows at once.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research Workspace",
  description: "A provenance-first academic research and writing workspace."
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const language = await readAppLanguage();
  return (
    <html lang={language} suppressHydrationWarning>
      <head>
        {/* Applies the chosen page and text colours before the first paint (see theme.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript }} />
      </head>
      <body><LanguageProvider language={language}>{children}</LanguageProvider></body>
    </html>
  );
}
