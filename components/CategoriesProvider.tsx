// =============================================================
// components/CategoriesProvider.tsx
// =============================================================
// Hands the categories, read once in app/[locale]/layout.tsx, to
// every client component. Server components call getCategories().
// =============================================================

"use client";

import { createContext, useContext, type ReactNode } from "react";
import { BUILT_IN_CATEGORIES, type SiteCategory } from "@/lib/categories";

const Categories = createContext<SiteCategory[]>(BUILT_IN_CATEGORIES);

export default function CategoriesProvider({ categories, children }: { categories: SiteCategory[]; children: ReactNode }) {
  return <Categories.Provider value={categories}>{children}</Categories.Provider>;
}

/** The active categories, by price group */
export const useCategories = () => useContext(Categories);
