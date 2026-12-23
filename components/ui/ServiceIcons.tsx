// =============================================================
// components/ui/ServiceIcons.tsx
// =============================================================
// Small line icons that sit next to a word: any icon, or the one of a
// booking mode. Categories have CategoryLabel. For large pictures use ObjectPicture, whose 3D
// objects lose their detail at the size of a line of text.
// Decorative: the word next to them carries the meaning.
// =============================================================

import type { ReactNode } from "react";
import { CalendarClock, CalendarDays, Phone, type LucideIcon } from "lucide-react";

const MODE_ICON: Record<string, LucideIcon> = { contact: Phone, date: CalendarDays, full: CalendarClock };

/** An icon and its text on one line; the icon keeps the text's colour */
export function IconText({ icon: Icon, size = 16, children }: { icon: LucideIcon; size?: number; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.375em", maxWidth: "100%" }}>
      <Icon size={size} strokeWidth={2} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span style={{ minWidth: 0 }}>{children}</span>
    </span>
  );
}

export function ModeLabel({ mode, size = 14, children }: { mode: string; size?: number; children: ReactNode }) {
  return <IconText icon={MODE_ICON[mode] ?? Phone} size={size}>{children}</IconText>;
}
