import type { Metadata } from "next";
import type { ReactNode } from "react";

import { appearanceBootScript } from "../lib/theme-tone";
import "./styles.css";

export const metadata: Metadata = {
  title: "Research Workspace",
  description: "A provenance-first academic research and writing workspace."
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        {/* Applies the chosen page and text colours before the first paint (see theme.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
