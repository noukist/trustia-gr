// =============================================================
// lib/theme.ts
// =============================================================
// Turns the three colours an admin picks into every shade the site
// uses, as CSS variables.
//
//   primary — buttons, links, headings
//   accent  — highlights, badges, stars
//   deep    — hero background, footer, dark sections
//
// The admin is free to pick anything, so the maths protects the
// reader: when a colour is too light for the text that sits on it,
// it is darkened just enough and the change is reported back.
//
// Works in OKLCH, where "a bit darker" looks equally darker for
// pink, blue or green. No server or browser APIs in here: the layout,
// the admin tab and the social image all share this file.
// =============================================================

export interface ThemeColors {
  primary: string;
  accent:  string;
  deep:    string;
}

export interface ThemePreset {
  id:     string;
  nameEl: string;
  nameEn: string;
  colors: ThemeColors;
}

export type ThemeVars = Record<`--color-${string}`, string>;

// ── Ready palettes (the first one is the site's own) ─────────
export const THEME_PRESETS: ThemePreset[] = [
  { id: "trustia",  nameEl: "Τιρκουάζ και χρυσό",   nameEn: "Teal and gold",         colors: { primary: "#2A8F8F", accent: "#D4A039", deep: "#0C5252" } },
  { id: "pine",     nameEl: "Πεύκο και ροδάκινο",   nameEn: "Pine and peach",        colors: { primary: "#24614B", accent: "#F2A07F", deep: "#17332B" } },
  { id: "aegean",   nameEl: "Ήρεμο Αιγαίο",         nameEn: "Calm Aegean",           colors: { primary: "#2F5D8C", accent: "#F0C66E", deep: "#1B2E40" } },
  { id: "pinkblue", nameEl: "Ροζ και μπλε",         nameEn: "Pink and blue",         colors: { primary: "#B8436F", accent: "#9CC3E6", deep: "#24345C" } },
  { id: "lavender", nameEl: "Λεβάντα και μέντα",    nameEn: "Lavender and mint",     colors: { primary: "#6B55A3", accent: "#A8DCC5", deep: "#352A5C" } },
  { id: "plum",     nameEl: "Δαμάσκηνο και ροδί",   nameEn: "Plum and blush",        colors: { primary: "#7A3B63", accent: "#F2B8A2", deep: "#42203A" } },
  { id: "olive",    nameEl: "Ελιά και μουστάρδα",   nameEn: "Olive and mustard",     colors: { primary: "#5E6B2F", accent: "#E3B23C", deep: "#343D1B" } },
  { id: "graphite", nameEl: "Γραφίτης και λεμόνι",  nameEn: "Graphite and lemon",    colors: { primary: "#3B4A5A", accent: "#F4D35E", deep: "#1F2933" } },
];

export const DEFAULT_COLORS: ThemeColors = THEME_PRESETS[0].colors;

/**
 * The shades of the default palette. Keep equal to the @theme block in
 * app/globals.css: they are hand-picked there, so choosing "Τιρκουάζ και
 * χρυσό" must give exactly these and not calculated ones.
 */
const DEFAULT_VARS: ThemeVars = {
  "--color-primary":        "#2A8F8F",
  "--color-primary-light":  "#3AAFAF",
  "--color-primary-dark":   "#1A6E6E",
  "--color-primary-bg":     "#EBF7F7",
  "--color-accent":         "#D4A039",
  "--color-accent-light":   "#E8B84E",
  "--color-accent-dark":    "#B8882A",
  "--color-accent-bg":      "#FDF6E3",
  "--color-accent-text":    "#B8882A",
  "--color-accent-on-dark": "#D4A039",
  "--color-on-accent":      "#1A1A1A",
  "--color-deep":           "#0C5252",
  "--color-bg-dark":        "#111827",
};

// ── Colour maths ─────────────────────────────────────────────
type Lch = { l: number; c: number; h: number };

/** "#RRGGBB" only: the value ends up inside a style attribute */
export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function toLinearRgb(hex: string): number[] {
  return [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

function hexToLch(hex: string): Lch {
  const [r, g, b] = toLinearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(A, B),
    h: Math.atan2(B, A),
  };
}

function lchToLinearRgb({ l: L, c, h }: Lch): number[] {
  const A = c * Math.cos(h);
  const B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function lchToHex(color: Lch): string {
  // Some shades do not exist on screens: lower the saturation until they do
  let { c } = color;
  const l = Math.min(1, Math.max(0, color.l));
  let rgb = lchToLinearRgb({ ...color, l, c });
  while (c > 0.001 && rgb.some((v) => v < -0.0005 || v > 1.0005)) {
    c *= 0.96;
    rgb = lchToLinearRgb({ ...color, l, c });
  }
  return "#" + rgb.map((v) => {
    const x = Math.min(1, Math.max(0, v));
    const y = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(y * 255).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

/** WCAG contrast ratio, 1 to 21. Normal text needs 4.5. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = toLinearRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Moves only the lightness, step by step, until `hex` is readable against `other` */
function untilReadable(hex: string, other: string, ratio: number, step: number): string {
  let out = hex;
  const color = hexToLch(hex);
  while (contrast(out, other) < ratio && color.l > 0 && color.l < 1) {
    color.l += step;
    out = lchToHex(color);
  }
  return out;
}

/** Same hue, different lightness (absolute or relative) and saturation */
function shade(hex: string, change: { l?: number; by?: number; c?: number }): string {
  const { l, c, h } = hexToLch(hex);
  return lchToHex({ l: change.l ?? l + (change.by ?? 0), c: c * (change.c ?? 1), h });
}

// ── The theme ────────────────────────────────────────────────
function sameColors(a: ThemeColors, b: ThemeColors): boolean {
  return (["primary", "accent", "deep"] as const).every((k) => a[k].toUpperCase() === b[k].toUpperCase());
}

/** The preset these colours come from, if any */
export function findPreset(colors: ThemeColors): ThemePreset | undefined {
  return THEME_PRESETS.find((p) => sameColors(p.colors, colors));
}

/**
 * All CSS variables for three chosen colours, plus which of the three
 * had to be darkened so that white text on them stays readable.
 */
export function buildTheme(chosen: ThemeColors): { vars: ThemeVars; adjusted: (keyof ThemeColors)[] } {
  if (sameColors(chosen, DEFAULT_COLORS)) return { vars: DEFAULT_VARS, adjusted: [] };

  // White text sits on both: 4.5 is the normal limit, 8 leaves room for the faded texts of the footer
  const primary = untilReadable(chosen.primary.toUpperCase(), "#FFFFFF", 4.5, -0.01);
  const deep    = untilReadable(chosen.deep.toUpperCase(), "#FFFFFF", 8, -0.01);
  const accent  = chosen.accent.toUpperCase(); // any lightness is fine: its text colour adapts instead

  const onAccent = contrast(accent, "#1A1A1A") >= contrast(accent, "#FFFFFF") ? "#1A1A1A" : "#FFFFFF";
  const accentBg = shade(accent, { l: 0.97, c: 0.25 });

  return {
    vars: {
      "--color-primary":        primary,
      "--color-primary-light":  shade(primary, { by: 0.08 }),
      "--color-primary-dark":   shade(primary, { by: -0.09 }),
      "--color-primary-bg":     shade(primary, { l: 0.965, c: 0.14 }),
      "--color-accent":         accent,
      "--color-accent-light":   shade(accent, { by: 0.06 }),
      // Hover of accent buttons: moves away from the text colour, never towards it
      "--color-accent-dark":    shade(accent, { by: onAccent === "#FFFFFF" ? -0.07 : -0.05 }),
      "--color-accent-bg":      accentBg,
      "--color-accent-text":    untilReadable(accent, accentBg, 4.5, -0.01),
      "--color-accent-on-dark": untilReadable(accent, deep, 4.5, 0.01),
      "--color-on-accent":      onAccent,
      "--color-deep":           deep,
      "--color-bg-dark":        shade(deep, { by: -0.06, c: 0.8 }),
    },
    adjusted: [
      ...(primary !== chosen.primary.toUpperCase() ? (["primary"] as const) : []),
      ...(deep !== chosen.deep.toUpperCase() ? (["deep"] as const) : []),
    ],
  };
}

/** Reads the JSON stored in platform_settings; null when it is missing or malformed */
export function parseThemeColors(value: unknown): ThemeColors | null {
  if (typeof value !== "object" || value === null) return null;
  const { primary, accent, deep } = value as Record<string, unknown>;
  return isHexColor(primary) && isHexColor(accent) && isHexColor(deep) ? { primary, accent, deep } : null;
}
