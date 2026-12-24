// =============================================================
// components/ui/CategoryLabel.tsx
// =============================================================
// The name of a category with its small line icon. The first 53 have
// an icon of their own; for those an admin adds, or gives another
// picture, the icon follows the 3D object that was picked.
// =============================================================

"use client";

import type { ReactNode } from "react";
import {
  AppWindow, ArrowUpDown, Axe, Baby, Bike, Blinds, BookOpen, BrickWall, Brush, Bug, Building2,
  Camera, Car, CarFront, Cctv, CircleGauge, Clock, Construction, CookingPot, DoorClosed, DraftingCompass, Droplets,
  Dumbbell, Eye, Fence, Flame, FlameKindling, Flower2, Gift, GraduationCap, Grid3x3, Hammer, Hand,
  HardHat, Heart, HeartHandshake, Heater, House, KeyRound, Laptop, Layers, Package, PaintRoller, PaintbrushVertical,
  PawPrint, Phone, PlugZap, RectangleHorizontal, Ruler, Scissors, Shirt, ShoppingBag, Shovel,
  Smartphone, Snowflake, Sofa, SprayCan, Square, Star, Sun, Tent, Thermometer, Truck,
  Wallpaper, WashingMachine, Waves, Wrench, Zap, Armchair, type LucideIcon,
} from "lucide-react";
import { useCategories } from "@/components/CategoriesProvider";
import { IconText } from "@/components/ui/ServiceIcons";
import { findCategory } from "@/lib/categories";
import { CATEGORY_PICTURE } from "@/lib/categoryPictures";

/** By category id, for the starting set in lib/constants.ts */
const CATEGORY_ICON: Record<string, LucideIcon> = {
  "house-cleaning": SprayCan, "office-cleaning": Building2, "ironing": Shirt, "gardening": Flower2,
  "pet-sitting": PawPrint, "small-moving": Package, "babysitting": Baby, "elderly-care": HeartHandshake,
  "tutoring": GraduationCap, "plumber": Wrench, "electrician": Zap, "painter": PaintRoller,
  "handyman": Hammer, "hvac": Snowflake, "locksmith": KeyRound, "moving": Truck, "pest-control": Bug,
  "furniture-assembly": Armchair, "appliance-repair": WashingMachine, "windows-frames": AppWindow,
  "awnings": Tent, "security-doors": DoorClosed, "drainage": Droplets, "drywall": Layers,
  "flooring": RectangleHorizontal, "tiles-marble": Grid3x3, "plastering": PaintbrushVertical, "carpentry": Axe,
  "railings": Fence, "heating": Flame, "boiler-service": Heater, "wallpaper": Wallpaper, "glass-glazing": Square, "alarms-cctv": Cctv,
  "shutters": Blinds, "nail-tech": Hand, "makeup-artist": Brush, "hairdresser": Scissors, "lash-brow": Eye,
  "renovation": HardHat, "architect": DraftingCompass, "civil-engineer": Ruler, "interior-designer": Sofa,
  "solar-panels": Sun, "smart-home": Smartphone, "kitchen-bath": CookingPot, "insulation": Thermometer,
  "structural": BrickWall, "fireplaces": FlameKindling, "elevators": ArrowUpDown, "pools": Waves,
  "fencing": Fence, "excavation": Shovel,
};

/** By 3D object, see PICTURES in lib/categoryPictures.ts; anything else is a wrench */
const OBJECT_ICON: Record<string, LucideIcon> = {
  car: Car, bodywork: SprayCan, battery: PlugZap, tyre: CircleGauge, carwash: CarFront, motorbike: Bike,
  laptop: Laptop, photo: Camera, dumbbell: Dumbbell, handyman: Hammer, electrician: Zap, painter: PaintRoller,
  key: KeyRound, renovation: HardHat, bricks: BrickWall, digger: Shovel, cone: Construction, moving: Truck, cleaning: SprayCan,
  gardener: Flower2, fence: Fence, pool: Waves, solar: Sun, hvac: Snowflake, heating: Flame, boiler: Heater, fireplace: FlameKindling,
  insulation: Thermometer, washer: WashingMachine, ironing: Shirt, kitchen: CookingPot, armchair: Sofa, carpentry: Axe,
  flooring: RectangleHorizontal, tiles: Grid3x3, plastering: PaintbrushVertical, drywall: Layers, wallpaper: Wallpaper,
  window: AppWindow, glazing: Square, shutter: Blinds, awning: Tent, safedoor: DoorClosed, railing: Fence, elevator: ArrowUpDown,
  camera: Cctv, smart: Smartphone, pest: Bug, architect: DraftingCompass, hairdresser: Scissors, makeup: Brush, nails: Hand,
  lashes: Eye, pet: PawPrint, baby: Baby, care: HeartHandshake, books: BookOpen, heart: Heart, gift: Gift, bag: ShoppingBag,
  phone: Phone, clock: Clock, star: Star, home: House,
};

export default function CategoryLabel({ id, size = 15, children }: { id: string | undefined; size?: number; children: ReactNode }) {
  const category = findCategory(useCategories(), id);
  const own      = category && category.picture === CATEGORY_PICTURE[category.id] ? CATEGORY_ICON[category.id] : undefined;
  return <IconText icon={own ?? OBJECT_ICON[category?.picture ?? ""] ?? Wrench} size={size}>{children}</IconText>;
}
