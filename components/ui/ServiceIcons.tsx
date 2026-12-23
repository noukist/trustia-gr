// =============================================================
// components/ui/ServiceIcons.tsx
// =============================================================
// Small line icons that sit next to a word: one per category and one
// per booking mode. For large pictures use ObjectPicture, whose 3D
// objects lose their detail at the size of a line of text.
// Decorative: the word next to them carries the meaning.
// =============================================================

import type { ReactNode } from "react";
import {
  AppWindow, ArrowUpDown, Axe, Baby, Blinds, BrickWall, Brush, Bug, Building2,
  CalendarClock, CalendarDays, Cctv, CookingPot, DoorClosed, DraftingCompass, Droplets,
  Eye, Fence, Flame, FlameKindling, Flower2, GraduationCap, Grid3x3, Hammer, Hand,
  HardHat, HeartHandshake, KeyRound, Layers, Package, PaintRoller, PaintbrushVertical,
  PawPrint, Phone, RectangleHorizontal, Ruler, Scissors, Shirt, Shovel,
  Smartphone, Snowflake, Sofa, SprayCan, Square, Sun, Tent, Thermometer, Truck,
  Wallpaper, WashingMachine, Waves, Wrench, Zap, Armchair, type LucideIcon,
} from "lucide-react";

/** By category id, see CATEGORIES in lib/constants.ts */
const CATEGORY_ICON: Record<string, LucideIcon> = {
  "house-cleaning": SprayCan, "office-cleaning": Building2, "ironing": Shirt, "gardening": Flower2,
  "pet-sitting": PawPrint, "small-moving": Package, "babysitting": Baby, "elderly-care": HeartHandshake,
  "tutoring": GraduationCap, "plumber": Wrench, "electrician": Zap, "painter": PaintRoller,
  "handyman": Hammer, "hvac": Snowflake, "locksmith": KeyRound, "moving": Truck, "pest-control": Bug,
  "furniture-assembly": Armchair, "appliance-repair": WashingMachine, "windows-frames": AppWindow,
  "awnings": Tent, "security-doors": DoorClosed, "drainage": Droplets, "drywall": Layers,
  "flooring": RectangleHorizontal, "tiles-marble": Grid3x3, "plastering": PaintbrushVertical, "carpentry": Axe,
  "railings": Fence, "heating": Flame, "wallpaper": Wallpaper, "glass-glazing": Square, "alarms-cctv": Cctv,
  "shutters": Blinds, "nail-tech": Hand, "makeup-artist": Brush, "hairdresser": Scissors, "lash-brow": Eye,
  "renovation": HardHat, "architect": DraftingCompass, "civil-engineer": Ruler, "interior-designer": Sofa,
  "solar-panels": Sun, "smart-home": Smartphone, "kitchen-bath": CookingPot, "insulation": Thermometer,
  "structural": BrickWall, "fireplaces": FlameKindling, "elevators": ArrowUpDown, "pools": Waves,
  "fencing": Fence, "excavation": Shovel,
};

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

export function CategoryLabel({ id, size = 15, children }: { id: string | undefined; size?: number; children: ReactNode }) {
  return <IconText icon={(id && CATEGORY_ICON[id]) || Wrench} size={size}>{children}</IconText>;
}

export function ModeLabel({ mode, size = 14, children }: { mode: string; size?: number; children: ReactNode }) {
  return <IconText icon={MODE_ICON[mode] ?? Phone} size={size}>{children}</IconText>;
}
