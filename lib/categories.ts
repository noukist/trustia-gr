// =============================================================
// lib/categories.ts
// =============================================================
// The categories as the site shows them. They live in the database
// table `categories`, which admins edit in the tab "Κατηγορίες".
// The list in lib/constants.ts is the starting set: it gives the
// pictures of the first 52 and stands in when the database cannot
// be reached.
//
//   Server:  const categories = await getCategories()   (lib/categories-server.ts)
//   Client:  const categories = useCategories()          (components/CategoriesProvider.tsx)
//   One:     findCategory(categories, id)
// =============================================================

import { CATEGORIES, POPULAR_CATEGORY_IDS, type Category } from "@/lib/constants";
import { CATEGORY_PICTURE, LENS_OBJECTS, LENS_RING, PICTURES } from "@/lib/categoryPictures";

export type Tier = Category["tier"];

export interface SiteCategory extends Pick<Category, "id" | "nameEl" | "nameEn" | "tier"> {
  /** Name of its 3D object, see PICTURES in lib/categoryPictures.ts */
  picture: string;
  /** The switch of the admin: do its professionals take bookings on the site? (migration 180) */
  booking: boolean;
}

/** The three ways of professionals.booking_mode */
export type BookingWay = "contact" | "date" | "full";

/** A row of the table `categories` */
export interface CategoryRow {
  id:         string;
  name_el:    string;
  name_en:    string | null;
  tier:       string;
  icon:       string | null;
  active:     boolean;
  sort_order: number | null;
  online_booking: boolean;
}
export const CATEGORY_COLUMNS = "id,name_el,name_en,tier,icon,active,sort_order,online_booking";

export const TIER_ORDER: Tier[] = ["light", "trades", "specialists"];
/** The price groups as the admin panel names them */
export const TIER_NAME: Record<Tier, string> = { light: "Ελαφριές υπηρεσίες", trades: "Τεχνικοί και ομορφιά", specialists: "Ειδικοί και επιχειρήσεις" };
/** Subject of the contact message a professional sends when their trade is missing */
export const CATEGORY_REQUEST_SUBJECT = "Νέα κατηγορία";

const FALLBACK_PICTURE = "toolbox";

/**
 * The object of a row. `icon` holds an object's name once an admin has
 * picked one; the first 52 rows still hold names of older line icons
 * ("Wrench"), which are no objects and so fall through to our own map.
 */
export function pictureOf(row: Pick<CategoryRow, "id" | "icon">): string {
  return row.icon && Object.hasOwn(PICTURES, row.icon) ? row.icon : CATEGORY_PICTURE[row.id] ?? FALLBACK_PICTURE;
}

const builtIn = ({ id, nameEl, nameEn, tier }: Category): SiteCategory =>
  ({ id, nameEl, nameEn, tier, picture: CATEGORY_PICTURE[id] ?? FALLBACK_PICTURE, booking: false });

export const BUILT_IN_CATEGORIES: SiteCategory[] = CATEGORIES.map(builtIn);

/** Database rows as categories, by price group and then by their order. Without rows: the starting set. */
export function toCategories(rows: unknown): SiteCategory[] {
  if (!Array.isArray(rows)) return BUILT_IN_CATEGORIES;
  const list = (rows as CategoryRow[])
    .filter((r) => r.active && TIER_ORDER.includes(r.tier as Tier))
    .sort((a, b) => TIER_ORDER.indexOf(a.tier as Tier) - TIER_ORDER.indexOf(b.tier as Tier)
      || (a.sort_order ?? 0) - (b.sort_order ?? 0)
      || a.name_el.localeCompare(b.name_el, "el"))
    .map((r) => ({ id: r.id, nameEl: r.name_el, nameEn: r.name_en || r.name_el, tier: r.tier as Tier, picture: pictureOf(r), booking: r.online_booking }));
  return list.length ? list : BUILT_IN_CATEGORIES;
}

/**
 * One category by id. A category that was switched off is not in the list,
 * but its professionals keep their profile, so its name is still found here.
 */
export function findCategory(list: SiteCategory[], id: string | null | undefined): SiteCategory | undefined {
  return list.find((c) => c.id === id) ?? BUILT_IN_CATEGORIES.find((c) => c.id === id);
}

/** Is one of these trades open for bookings on the site? The database asks the same (takes_online_booking, migration 180) */
export const booksOnline = (list: SiteCategory[], trades: string[]): boolean =>
  list.some((c) => c.booking && trades.includes(c.id));

/** What a professional chose, as far as their trades allow it. Without it there is only the phone */
export const bookingWay = (list: SiteCategory[], pro: { booking_mode?: BookingWay; category_ids?: string[] }): BookingWay =>
  pro.booking_mode && booksOnline(list, pro.category_ids ?? []) ? pro.booking_mode : "contact";

/** The homepage cards: the popular ones, topped up when some are switched off */
export function popularCategories(list: SiteCategory[]): SiteCategory[] {
  const popular = POPULAR_CATEGORY_IDS.flatMap((id) => list.find((c) => c.id === id) ?? []);
  return [...popular, ...list.filter((c) => !popular.includes(c))].slice(0, POPULAR_CATEGORY_IDS.length);
}

/**
 * What turns around the lens. Always as many as LENS_RING, because their
 * places are chosen to leave the handle free: a category that is switched
 * off gives its place to another one.
 */
export function lensRing(list: SiteCategory[]): typeof LENS_RING {
  const on     = (id: string) => id === "" || list.some((c) => c.id === id);
  const shown  = new Set(LENS_RING.filter((r) => on(r.categoryId)).map((r) => r.object));
  const others = list.filter((c) => LENS_OBJECTS.includes(c.picture) && !shown.has(c.picture))
    .filter((c, i, all) => all.findIndex((o) => o.picture === c.picture) === i)
    .map((c) => ({ categoryId: c.id, object: c.picture }));
  return LENS_RING.map((r) => (on(r.categoryId) ? r : others.shift() ?? LENS_RING[0]));
}

/** Address-friendly id from the English name: "Car Mechanic" becomes "car-mechanic" */
export function categoryId(nameEn: string): string {
  return nameEn.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
