// =============================================================
// app/actions/save-category.ts
// =============================================================
// Server Action: creates or changes a category.
//
// TABLE: categories. Rules of migration 028: Global admins, and staff
//   with "categories.edit" in their own categories. Only a Global admin
//   moves one to another price group. `icon` holds the name of the 3D object. Categories are never
//   deleted, because professionals point to them; they are switched off.
// =============================================================

"use server";

import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY_COLUMNS, TIER_ORDER, categoryId, type CategoryRow, type Tier } from "@/lib/categories";
import { CATEGORIES_CACHE_TAG } from "@/lib/categories-server";
import { CATEGORIES } from "@/lib/constants";
import { PICTURES } from "@/lib/categoryPictures";
import { normalize } from "@/lib/location";

export interface CategoryInput {
  /** Empty for a new category */
  id?:     string;
  nameEl:  string;
  nameEn:  string;
  tier:    Tier;
  picture: string;
  active:  boolean;
  /** Its professionals take bookings on the site (migration 180) */
  booking: boolean;
}

type Result = { ok: true; row: CategoryRow } | { ok: false; message: string };
const no = (message: string): Result => ({ ok: false, message });

/** /<id>/<area> is the page of a category in an area, so these first words are taken by other pages */
const TAKEN = ["professional", "professionals", "business", "register", "login", "auth", "api", "admin", "dashboard", "services", "review", "en", "el"];
/** New categories come after the first 52 of their price group */
const FIRST_NEW_PLACE = 100;

export async function saveCategory(input: CategoryInput): Promise<Result> {
  // ── What was typed ─────────────────────────────────────────
  const nameEl = String(input.nameEl ?? "").trim().replace(/\s+/g, " ");
  const nameEn = String(input.nameEn ?? "").trim().replace(/\s+/g, " ");
  if (!nameEl || nameEl.length > 60)              return no("Γράψε το ελληνικό όνομα, έως 60 γράμματα.");
  if (!nameEn || nameEn.length > 60)              return no("Γράψε το αγγλικό όνομα, έως 60 γράμματα.");
  if (!TIER_ORDER.includes(input.tier))           return no("Διάλεξε ομάδα τιμής.");
  if (!Object.hasOwn(PICTURES, input.picture))    return no("Διάλεξε εικονίδιο.");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Συνδέσου ξανά και δοκίμασε πάλι.");

  const { data, error: readError } = await supabase.from("categories").select(CATEGORY_COLUMNS).is("deleted_at", null);
  if (readError || !data) return no("Δεν διαβάστηκαν οι κατηγορίες. Δοκίμασε ξανά.");
  const rows = data as unknown as CategoryRow[];

  const twin = rows.find((r) => r.id !== input.id &&
    (normalize(r.name_el) === normalize(nameEl) || normalize(r.name_en ?? "") === normalize(nameEn)));
  if (twin) return no(`Υπάρχει ήδη η κατηγορία «${twin.name_el}»${twin.active ? "" : ", αλλά είναι κλειστή. Άνοιξέ την από τη λίστα"}.`);

  const values = { name_el: nameEl, name_en: nameEn, tier: input.tier, icon: input.picture, online_booking: input.booking === true };
  let write;

  if (input.id) {
    // ── Change ───────────────────────────────────────────────
    const old = rows.find((r) => r.id === input.id);
    if (!old) return no("Η κατηγορία δεν βρέθηκε. Άνοιξε ξανά τη σελίδα.");

    if (old.active && !input.active) {
      if (rows.filter((r) => r.active).length === 1) return no("Πρέπει να μένει ανοιχτή τουλάχιστον μία κατηγορία.");
      // The names of the first 52 are also in the code; a newer one lives only here,
      // and its professionals would be left without the name of their trade
      if (!CATEGORIES.some((c) => c.id === old.id)) {
        // Counted by the database: staff may not see every professional
        const { data: counts, error } = await supabase.rpc("staff_category_counts");
        const count = Number((counts as { category_id: string; professionals: number }[] | null)?.find((c) => c.category_id === old.id)?.professionals ?? 0);
        if (error) return no("Δεν ελέγχθηκε αν έχει επαγγελματίες. Δοκίμασε ξανά.");
        if (count) return no(count === 1 ? "Δεν κλείνει, γιατί έχει 1 επαγγελματία." : `Δεν κλείνει, γιατί έχει ${count} επαγγελματίες.`);
      }
    }
    write = supabase.from("categories").update({ ...values, active: input.active === true }).eq("id", old.id);
  } else {
    // ── New ──────────────────────────────────────────────────
    const id = categoryId(nameEn);
    if (id.length < 2)      return no("Γράψε το αγγλικό όνομα με λατινικά γράμματα. Από αυτό γίνεται η διεύθυνση της σελίδας.");
    if (TAKEN.includes(id) || rows.some((r) => r.id === id)) return no("Αυτό το αγγλικό όνομα χρησιμοποιείται ήδη. Γράψε κάτι λίγο διαφορετικό.");
    const last = Math.max(FIRST_NEW_PLACE - 1, ...rows.map((r) => r.sort_order ?? 0));
    write = supabase.from("categories").insert({ id, ...values, active: true, sort_order: last + 1 });
  }

  // .select() returns the written row, so a write the policy ignored is not reported as saved
  const { data: saved, error } = await write.select(CATEGORY_COLUMNS);
  if (error || !saved?.length) {
    console.error("[saveCategory] DB error:", error?.message ?? "no row written");
    return no(error?.message === "price_group_is_for_global_admins"
      ? "Την ομάδα τιμής την αλλάζει μόνο ο Global admin."
      : "Δεν αποθηκεύτηκε. Δεν έχεις δικαίωμα για αυτή την κατηγορία.");
  }

  updateTag(CATEGORIES_CACHE_TAG); // the next page view already has it
  return { ok: true, row: saved[0] as unknown as CategoryRow };
}
