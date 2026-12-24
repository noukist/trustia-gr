// =============================================================
// lib/three/palette.ts
// =============================================================
// Translates the site's CSS colours into the colours of the 3D
// objects, so the graphics follow the palette chosen in the admin
// panel (tab "Εμφάνιση").
// =============================================================

import { DEFAULT_COLORS } from "@/lib/theme";

/** Colour numbers, by the material names used in objects.js */
export interface ObjectPalette {
  teal:  number;
  deep:  number;
  gold:  number;
  coral: number;
  tint:  number;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of colour a, the rest of colour b */
function mix(a: string, b: string, share: number): number {
  const other = channels(b);
  return channels(a).reduce((out, v, i) => out * 256 + Math.round(v * share + other[i] * (1 - share)), 0);
}

/**
 * The palette active on the page right now, or undefined for the site's
 * own teal and gold, which objects.js already has hand-picked.
 */
export function readObjectPalette(): ObjectPalette | undefined {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  const primary = get("--color-primary");
  const accent  = get("--color-accent");

  const isDefault =
    primary.toUpperCase() === DEFAULT_COLORS.primary && accent.toUpperCase() === DEFAULT_COLORS.accent;
  if (isDefault || !/^#[0-9a-f]{6}$/i.test(primary) || !/^#[0-9a-f]{6}$/i.test(accent)) return undefined;

  return {
    teal:  mix(primary, primary, 1),
    deep:  mix(get("--color-primary-dark"), primary, 1),
    gold:  mix(accent, accent, 1),
    coral: mix(accent, primary, 0.55), // a fourth colour, between the two
    tint:  mix(primary, "#ffffff", 0.24),
  };
}

/** Sent inside the preview of the admin panel, where colours change without a reload */
export const PALETTE_EVENT = "trustia:palette";

/** Runs `redraw` when the colours of an open page change; returns the clean-up */
export function onPaletteChange(redraw: (palette: ObjectPalette | undefined) => void): () => void {
  const run = () => redraw(readObjectPalette());
  window.addEventListener(PALETTE_EVENT, run);
  return () => window.removeEventListener(PALETTE_EVENT, run);
}
