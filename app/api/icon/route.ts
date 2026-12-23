// =============================================================
// app/api/icon/route.ts — Browser-tab icon
// =============================================================
// The house mark as SVG, in the colours chosen in the admin panel.
// Browsers without SVG icons use app/favicon.ico instead.
// Wired in through metadata.icons in app/[locale]/layout.tsx.
// =============================================================

import { houseSvg } from "@/lib/brand";
import { DEFAULT_COLORS, buildTheme } from "@/lib/theme";
import { getThemeColors } from "@/lib/theme-server";

export async function GET() {
  const { vars } = buildTheme((await getThemeColors()) ?? DEFAULT_COLORS);
  const svg = houseSvg({
    house:  vars["--color-primary"],
    accent: vars["--color-accent"],
    knob:   vars["--color-primary-dark"],
  });
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300, stale-while-revalidate=86400" },
  });
}
