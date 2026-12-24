// =============================================================
// lib/long-word.ts
// =============================================================
// «Ελαιοχρωματιστής» in the size of a page title is wider than a phone
// beside the picture, and broke in two: "Ελαιοχρωματισ-τής". The size
// follows the longest word; the full size stays wherever it fits.
// =============================================================
import type { CSSProperties } from "react";

export function longWord(title: string): CSSProperties | undefined {
  const letters = Math.max(...title.split(/[\s,]+/).map((word) => word.length));
  if (letters < 12) return undefined;
  // 9.5rem: the margins of the page and the picture. 0.6: how wide a letter is, for its height
  return { fontSize: `min(var(--type-5), calc((100vw - 9.5rem) / ${(letters * 0.6).toFixed(1)}))` };
}
