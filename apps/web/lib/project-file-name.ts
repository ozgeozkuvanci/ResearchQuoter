import { t } from "./i18n";

export const projectFileExtension = "rwproje";

// "Tez: Bölüm 1" becomes a file name Windows accepts.
export function projectFileName(name: string): string {
  const safe = [...name].map((character) => character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? " " : character).join("").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return `${safe.length === 0 ? t("Proje") : safe.slice(0, 120)}.${projectFileExtension}`;
}
