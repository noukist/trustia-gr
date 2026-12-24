// =============================================================
// lib/graphics.ts
// =============================================================
// The site's graphics that an admin can switch: how the homepage
// house is dressed (plain, Christmas, Easter) and the large 3D object
// on top of every category. Edited in the admin tab "Εμφάνιση".
// =============================================================

/** What the house wears */
export type Season = "none" | "christmas" | "easter";

export interface GraphicsSettings {
  /** "auto" follows the calendar; anything else stays until it is changed */
  season:     "auto" | Season;
  /** The large 3D object on category pages */
  category3d: boolean;
}

/** Used until an admin saves something else */
export const DEFAULT_GRAPHICS: GraphicsSettings = { season: "auto", category3d: true };

const SEASON_VALUES = ["auto", "none", "christmas", "easter"];

export function isSeason(value: unknown): value is GraphicsSettings["season"] {
  return typeof value === "string" && SEASON_VALUES.includes(value);
}

/** Reads what is stored in platform_settings; anything unexpected falls back to the default */
export function parseGraphics(value: unknown): GraphicsSettings {
  const v = (value ?? {}) as Partial<Record<keyof GraphicsSettings, unknown>>;
  return {
    season:     isSeason(v.season) ? v.season : DEFAULT_GRAPHICS.season,
    category3d: typeof v.category3d === "boolean" ? v.category3d : DEFAULT_GRAPHICS.category3d,
  };
}

/** Orthodox Easter Sunday as a UTC date (Meeus' Julian algorithm; 13 days apart until 2099) */
export function orthodoxEaster(year: number): Date {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const n = d + e + 114;
  return new Date(Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1 + 13));
}

/** Christmas: 1 December to 7 January. Easter: from two weeks before Easter Sunday to one week after. */
export function seasonOn(date: Date): Season {
  // The calendar day in Greece, whatever the clock of the server says
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" })
    .format(date).split("-").map(Number);
  if (m === 12 || (m === 1 && d <= 7)) return "christmas";
  const days = (Date.UTC(y, m - 1, d) - orthodoxEaster(y).getTime()) / 86_400_000;
  return days >= -14 && days <= 7 ? "easter" : "none";
}

export function activeSeason(settings: GraphicsSettings, now = new Date()): Season {
  return settings.season === "auto" ? seasonOn(now) : settings.season;
}
