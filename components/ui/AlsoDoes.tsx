// =============================================================
// components/ui/AlsoDoes.tsx
// =============================================================
// On a card of the search: "Κάνει και: Ηλεκτρολόγος, Υδραυλικός +2".
// Nothing for a professional with one trade.
// =============================================================

import { use } from "react";
import { useLocale } from "next-intl";
import { findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";

const SHOWN = 2;

export default function AlsoDoes({ trades, except }: { trades: string[]; except: string }) {
  const en   = useLocale() === "en";
  const list = use(getCategories());
  // A service that closed meanwhile has no name here, and is left out
  const names = trades.filter((id) => id !== except).flatMap((id) => {
    const category = findCategory(list, id);
    return category ? [en ? category.nameEn : category.nameEl] : [];
  });
  if (names.length === 0) return null;
  return (
    <p style={{ margin: "0.15rem 0 0", fontSize: "0.8125rem", lineHeight: 1.45, color: "var(--color-text-muted)" }}>
      {en ? "Also: " : "Κάνει και: "}{names.slice(0, SHOWN).join(", ")}{names.length > SHOWN && ` +${names.length - SHOWN}`}
    </p>
  );
}
