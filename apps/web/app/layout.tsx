import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./styles.css";

export const metadata: Metadata = {
  title: "Research Workspace",
  description: "A provenance-first academic research and writing workspace."
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        {/* Applies night mode before the first paint (see theme.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("research-workspace.theme")==="night")document.documentElement.dataset.theme="night"}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
