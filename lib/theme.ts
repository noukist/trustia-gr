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
  "--color-accent-text":    "#855F0F",
  "--color-accent-large":   "#AF8128", // accent-coloured large titles: closer to the gold itself
  "--color-accent-on-dark": "#D4A039",
  "--color-on-accent":      "#1A1A1A",
  "--color-deep":           "#0C5252",
  "--color-bg-dark":        "#093838",
  "--color-primary-text":   "#1F7575", // the brand teal, darkened until small text reads well
  "--color-primary-fill":   "#1F7F7F", // the same, for surfaces under white text
  "--color-heading":        "#0C5252",
};

/** What does not depend on the palette, on a light page. Keep equal to @theme in app/globals.css */
const LIGHT: ThemeVars = {
  "--color-text":            "#1F2937",
  "--color-text-muted":      "#5F6673",
  "--color-border":          "#E5E7EB",
  "--color-border-strong":   "#D1D5DB",
  "--color-bg":              "#FFFFFF",
  "--color-bg-light":        "#F9FAFB",
  "--color-bg-elevated":     "#FFFFFF",
  "--color-danger-text":     "#B3261E",
  "--color-danger-bg":       "#FEF0EF",
  "--color-danger-border":   "#F9C9C5",
  "--color-danger-fill":     "#C93A2B",
  "--color-success-text":    "#166534",
  "--color-success-bg":      "#E2F6EA",
  "--color-success-border":  "#A9DDBE",
  "--color-success-fill":    "#1B7F43",
  "--color-warning-text":    "#8A4B0B",
  "--color-warning-bg":      "#FEF3D3",
  "--color-warning-border":  "#F5CF6B",
  "--color-warning-fill":    "#A85B08",
  "--color-info-text":       "#1D4ED8",
  "--color-info-bg":         "#E3EDFD",
  "--color-info-border":     "#B5CDF8",
  "--color-info-fill":       "#1D4ED8",
  "--color-neutral-text":    "#565D69",
  "--color-neutral-bg":      "#F1F3F5",
  "--color-neutral-border":  "#D1D5DB",
  "--color-neutral-fill":    "#565D69",
  "--color-violet-text":     "#6D35C9",
};

/** The states on a dark page: light letters on a dim tint */
const DARK_STATES: ThemeVars = {
  "--color-danger-text":     "#FFA79E",
  "--color-danger-bg":       "#3A1F1E",
  "--color-danger-border":   "#6E3733",
  "--color-danger-fill":     "#C93A2B",
  "--color-success-text":    "#7FDCA4",
  "--color-success-bg":      "#15332A",
  "--color-success-border":  "#2B5F48",
  "--color-success-fill":    "#1B7F43",
  "--color-warning-text":    "#F5C778",
  "--color-warning-bg":      "#382B14",
  "--color-warning-border":  "#6B5223",
  "--color-warning-fill":    "#A85B08",
  "--color-info-text":       "#A4C4FF",
  "--color-info-bg":         "#1D2B45",
  "--color-info-border":     "#38507D",
  "--color-info-fill":       "#2F5FD0",
  "--color-neutral-text":    "#B4BFC4",
  "--color-neutral-bg":      "#283438",
  "--color-neutral-border":  "#46565B",
  "--color-neutral-fill":    "#565D69",
  "--color-violet-text":     "#C9AEFF",
};

/** Behind the initials of a person without a photo. White letters read on all of them, in both themes. */
export const AVATAR_COLORS = [
  "var(--color-primary-fill)", "var(--color-primary-dark)", "var(--color-warning-fill)", "var(--color-success-fill)", "#7A4FD0",
];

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
      "--color-accent-large":   untilReadable(accent, shade(primary, { l: 0.965, c: 0.14 }), 3.1, -0.01),
      "--color-accent-on-dark": untilReadable(accent, deep, 4.5, 0.01),
      "--color-on-accent":      onAccent,
      "--color-deep":           deep,
      "--color-bg-dark":        shade(deep, { by: -0.06, c: 0.8 }),
      "--color-primary-text":   untilReadable(primary, shade(primary, { l: 0.965, c: 0.14 }), 4.8, -0.01),
      "--color-primary-fill":   primary, // already dark enough, see above
      "--color-heading":        deep,
    },
    adjusted: [
      ...(primary !== chosen.primary.toUpperCase() ? (["primary"] as const) : []),
      ...(deep !== chosen.deep.toUpperCase() ? (["deep"] as const) : []),
    ],
  };
}

// ── Light and dark ───────────────────────────────────────────

/** What a visitor can pick. "auto" follows the device. */
export const THEME_MODES = ["light", "dark", "auto"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
/** A cookie, so that the server already draws the first screen in the right one */
export const THEME_MODE_COOKIE = "theme";

export function parseThemeMode(value: unknown): ThemeMode {
  return THEME_MODES.find((m) => m === value) ?? "auto";
}

/**
 * The variables that change on a dark page. The brand colours themselves
 * (primary, accent, deep) stay: the 3D objects and the logo are painted
 * with them.
 */
function buildDark(light: ThemeVars): ThemeVars {
  const { "--color-primary": primary, "--color-accent": accent, "--color-deep": deep } = light;
  // Greys with a breath of the palette's own dark colour
  const grey     = (l: number, c = 0.3) => shade(deep, { l, c });
  const elevated = grey(0.275);
  const tint     = shade(primary, { l: 0.32, c: 0.45 });
  return {
    "--color-bg":             grey(0.205),
    "--color-bg-light":       grey(0.235),
    "--color-bg-elevated":    elevated,
    "--color-bg-dark":        grey(0.165),
    "--color-border":         grey(0.375),
    "--color-border-strong":  grey(0.5),
    "--color-text":           grey(0.95, 0.12),
    "--color-text-muted":     grey(0.765, 0.2),
    "--color-heading":        grey(0.95, 0.35),
    "--color-primary-bg":     tint,
    "--color-primary-text":   untilReadable(shade(primary, { l: 0.76 }), tint, 5, 0.01),
    "--color-accent-bg":      shade(accent, { l: 0.3, c: 0.35 }),
    "--color-accent-text":    untilReadable(accent, elevated, 6, 0.01),
    "--color-accent-large":   untilReadable(accent, elevated, 6, 0.01),
    ...DARK_STATES,
  };
}

/**
 * The style sheet of the root layout: light, dark, and the choice between
 * them by data-theme on <html>. Paper is always light. ".always-light" is
 * for what must stay white on a dark page, such as the printed cards.
 */
export function themeCss(colors: ThemeColors | null): string {
  const { vars } = buildTheme(colors ?? DEFAULT_COLORS);
  const write = (v: ThemeVars) => Object.entries(v).map(([name, value]) => `${name}:${value}`).join(";");
  const dark  = "color-scheme:dark;--shadow-sm:0 2px 8px rgba(0,0,0,.35);--shadow-card:0 4px 20px rgba(0,0,0,.4);"
    + `--shadow-lg:0 8px 40px rgba(0,0,0,.55);${write(buildDark(vars))}`;
  return [
    `:root,.always-light{color-scheme:light;${write({ ...vars, ...LIGHT })}}`,
    `@media screen{:root[data-theme="dark"]{${dark}}}`,
    `@media screen and (prefers-color-scheme:dark){:root[data-theme="auto"]{${dark}}}`,
  ].join("");
}

/** Reads the JSON stored in platform_settings; null when it is missing or malformed */
export function parseThemeColors(value: unknown): ThemeColors | null {
  if (typeof value !== "object" || value === null) return null;
  const { primary, accent, deep } = value as Record<string, unknown>;
  return isHexColor(primary) && isHexColor(accent) && isHexColor(deep) ? { primary, accent, deep } : null;
}
