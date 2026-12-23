// =============================================================
// lib/categories-server.ts
// =============================================================
// Reads the active categories from the database. Same idea as
// lib/graphics-server.ts: a cached request without the visitor's
// cookies, cleared when an admin saves (app/actions/save-category.ts).
// =============================================================

import { cache } from "react";
import { BUILT_IN_CATEGORIES, CATEGORY_COLUMNS, toCategories, type SiteCategory } from "@/lib/categories";

/** Cache tag cleared by the saveCategory action */
export const CATEGORIES_CACHE_TAG = "categories";

// cache(): one answer per page view, so components may also read it with use()
export const getCategories = cache(async (): Promise<SiteCategory[]> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return BUILT_IN_CATEGORIES;

  try {
    const res = await fetch(
      `${url}/rest/v1/categories?select=${CATEGORY_COLUMNS}&active=is.true&deleted_at=is.null`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        next:    { revalidate: 300, tags: [CATEGORIES_CACHE_TAG] },
      },
    );
    return res.ok ? toCategories(await res.json()) : BUILT_IN_CATEGORIES;
  } catch {
    return BUILT_IN_CATEGORIES; // the starting set is better than a page without services
  }
});
