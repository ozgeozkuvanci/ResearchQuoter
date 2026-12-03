// Page and text colours. The person picks a page colour and a text colour from small palettes and
// can make either darker or lighter with a slider (one step = 2 percentage points of lightness).
// The choice becomes CSS custom properties on <html>; a dark page also turns on night mode
// (<html data-theme="night">), which inverts PDF pages and keeps highlight text dark.

export const pageColors = [
  { id: "beyaz", name: "Beyaz", hex: "#ffffff" },
  { id: "krem", name: "Krem", hex: "#efe6d7" },
  { id: "adacayi", name: "Adaçayı", hex: "#b3b6a3" },
  { id: "bej", name: "Bej", hex: "#d0c4a7" },
  { id: "hasir", name: "Hasır", hex: "#ad945d" },
  { id: "kahve", name: "Kahve (gece)", hex: "#3a2a1f" }
] as const;

export const textColors = [
  { id: "siyah", name: "Siyah", hex: "#1f2328" },
  { id: "lacivert", name: "Lacivert", hex: "#1c2b4f" },
  { id: "bordo", name: "Bordo", hex: "#6b1d2c" },
  { id: "cikolata", name: "Bitter çikolata", hex: "#3b2417" },
  { id: "krem", name: "Krem", hex: "#f1e3c8" },
  { id: "beyaz", name: "Beyaz", hex: "#fbf8f2" }
] as const;

export type PageColor = (typeof pageColors)[number]["id"];
export type TextColor = (typeof textColors)[number]["id"];

export interface Appearance {
  page: PageColor;
  // "auto" follows the page: dark text on light pages, cream on dark ones.
  text: TextColor | "auto";
  pageShade: number;
  textShade: number;
  // Paper texture over the page: 0 is off, 1–10 from faint to strong.
  paper: number;
}

export const defaultAppearance: Appearance = { page: "beyaz", text: "auto", pageShade: 0, textShade: 0, paper: 0 };
export const nightAppearance: Appearance = { page: "kahve", text: "auto", pageShade: 0, textShade: 0, paper: 0 };
export const paperDefault = 4;

export const shadeStepPercent = 2;
const maxSteps = 10;

// The theme's own colours, used as they are when nothing is changed.
const dayPage: Record<string, string> = {
  "--app-bg": "#ffffff",
  "--surface": "#ffffff",
  "--surface-soft": "#f7f8fa",
  "--surface-hover": "#f0f2f5",
  "--border": "#e6e8eb",
  "--border-strong": "#d0d5dc"
};

const nightPage: Record<string, string> = {
  "--app-bg": "#2e2119",
  "--surface": "#3a2a1f",
  "--surface-soft": "#33251b",
  "--surface-hover": "#4a3628",
  "--border": "#54402f",
  "--border-strong": "#6b5340"
};

// Every property an appearance may set, so a new choice can clear the previous one first.
export const appearanceProperties = [...Object.keys(dayPage), "--text", "--muted", "--accent", "--accent-hover", "--accent-soft", "--quote-soft", "--ov-dalga", "--ov-kavis", "--paper-opacity"];

export function readAppearance(value: unknown): Appearance {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const page = pageColors.find((color) => color.id === record.page)?.id ?? "beyaz";
  const text = record.text === "auto" ? "auto" : (textColors.find((color) => color.id === record.text)?.id ?? "auto");
  const shade = (raw: unknown, [min, max]: [number, number]) => (typeof raw === "number" && Number.isFinite(raw) ? Math.max(min, Math.min(max, Math.round(raw))) : 0);
  const pageShade = shade(record.pageShade, shadeRange(pageHex(page)));
  return { page, text, pageShade, textShade: shade(record.textShade, shadeRange(textHex(isNightPage(page, pageShade), text))), paper: shade(record.paper, [0, 10]) };
}

// How far a colour can go darker and lighter before it hits black or white.
export function shadeRange(hex: string): [number, number] {
  const lightness = hexToHsl(hex)[2];
  return [-Math.min(maxSteps, Math.floor(lightness / shadeStepPercent)), Math.min(maxSteps, Math.floor((100 - lightness) / shadeStepPercent))];
}

export function pageHex(page: PageColor): string {
  return pageColors.find((color) => color.id === page)?.hex ?? "#ffffff";
}

// The text colour before its slider; "auto" is the theme's own ink.
export function textHex(night: boolean, text: TextColor | "auto"): string {
  if (text !== "auto") return textColors.find((color) => color.id === text)?.hex ?? "#1f2328";
  return night ? "#f1e3c8" : "#1f2328";
}

export function isNightPage(page: PageColor, pageShade: number): boolean {
  return isDark(shiftLightness(pageHex(page), pageShade * shadeStepPercent));
}

function isDark(hex: string): boolean {
  return hexToHsl(hex)[2] < 40;
}

export interface AppliedAppearance {
  night: boolean;
  paper: boolean;
  variables: Record<string, string>;
}

export function appearanceStyle(appearance: Appearance): AppliedAppearance {
  const { page, text, pageShade, textShade, paper } = readAppearance(appearance);
  const shift = pageShade * shadeStepPercent;
  const base = shiftLightness(pageHex(page), shift);
  const night = isNightPage(page, pageShade);
  const variables: Record<string, string> = {};

  if ((page !== "beyaz" && page !== "kahve") || shift !== 0) {
    if (page === "beyaz" || page === "kahve") {
      for (const [name, color] of Object.entries(page === "beyaz" ? dayPage : nightPage)) variables[name] = shiftLightness(color, shift);
    } else {
      const toward = night ? 1 : -1;
      variables["--surface"] = base;
      variables["--app-bg"] = shiftLightness(base, -3);
      variables["--surface-soft"] = shiftLightness(base, -2);
      variables["--surface-hover"] = shiftLightness(base, 5 * toward);
      variables["--border"] = shiftLightness(base, 10 * toward);
      variables["--border-strong"] = shiftLightness(base, 18 * toward);
    }
    // The wavy and curved highlights cut their edges out with the page colour.
    const surface = variables["--surface"] as string;
    variables["--ov-dalga"] = cutOut("0 0 20 40", "M0 0H20V6Q15 10 10 6T0 6Z M0 40H20V34Q15 38 10 34T0 34Z", surface);
    variables["--ov-kavis"] = cutOut("0 0 100 40", "M0 0H100V7Q52 3 0 10Z M0 40H100V34Q48 29 0 38Z", surface);
  }

  const ink = shiftLightness(textHex(night, text), textShade * shadeStepPercent);
  if (text !== "auto" || textShade !== 0) {
    variables["--text"] = ink;
    variables["--muted"] = mix(ink, variables["--surface"] ?? ((night ? nightPage : dayPage)["--surface"] as string), 0.4);
  }

  // On a tinted light page the bright blue of buttons and links would clash, so they take the
  // text colour (or a soft brown when the text is light or plain black).
  if (!night && page !== "beyaz") {
    const accent = text === "auto" || text === "siyah" || !isDark(ink) ? "#7a5534" : ink;
    variables["--accent"] = accent;
    variables["--accent-hover"] = shiftLightness(accent, -6);
    variables["--accent-soft"] = mix(accent, base, 0.86);
    variables["--quote-soft"] = mix("#f5c518", base, 0.8);
  }
  if (paper > 0) variables["--paper-opacity"] = String(Math.round((0.12 + paper * 0.06) * 100) / 100);
  return { night, paper: paper > 0, variables };
}

function cutOut(viewBox: string, path: string, color: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${viewBox}' preserveAspectRatio='none'><path fill='${color}' d='${path}'/></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, "%3C").replace(/>/g, "%3E").replace(/#/g, "%23")}")`;
}

export function mix(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex(a.map((channel, index) => channel + ((b[index] as number) - channel) * amount) as [number, number, number]);
}

export function shiftLightness(hex: string, percent: number): string {
  if (percent === 0) return hex.toLowerCase();
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h, s, Math.max(0, Math.min(100, l + percent)));
}

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, "0")).join("")}`;
}

function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((channel) => channel / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const a = sat * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return rgbToHex([channel(0), channel(8), channel(4)]);
}

// Page and text colours, kept per computer. The chosen colours are stored twice: the choice itself
// (for the menu) and the ready CSS (which layout.tsx applies before the first paint so the screen
// never flashes the wrong colour).
export const appearanceKey = "research-workspace.appearance";
export const appearanceCssKey = "research-workspace.appearance-css";

// Runs inline in <head>, before React: copies the stored CSS onto <html>.
export const appearanceBootScript = `try{var a=JSON.parse(localStorage.getItem("${appearanceCssKey}")||"null"),d=document.documentElement;if(a){if(a.night)d.dataset.theme="night";if(a.tinted)d.dataset.tinted="";if(a.paper)d.dataset.paper="";for(var k in a.variables)d.style.setProperty(k,a.variables[k])}else if(localStorage.getItem("research-workspace.theme")==="night")d.dataset.theme="night"}catch(e){}`;
