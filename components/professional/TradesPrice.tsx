// =============================================================
// components/professional/TradesPrice.tsx
// =============================================================
// One line under the trades, only when a tick changed the price: trades of
// different price groups are paid for each, those of one group once (163).
// The registration adds up the list prices; the dashboard asks the database,
// which also knows a price of one's own (my_price_with).
// =============================================================

"use client";

import { useLocale } from "next-intl";
import { useSay } from "@/lib/say";

export interface TradesPriceProps {
  before: number;
  after:  number;
  months: number;
  /** The end of the months they paid: nothing changes before it. Empty: the free months, nothing paid yet */
  paidUntil?: string | null;
}

export default function TradesPrice({ before, after, months, paidUntil }: TradesPriceProps) {
  const say    = useSay();
  const locale = useLocale();
  if (before === after) return null;

  const euro = (n: number) => new Intl.NumberFormat(locale === "en" ? "en-IE" : "el-GR", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  const over = !!paidUntil && new Date(paidUntil) < new Date();
  const day  = paidUntil && new Date(paidUntil).toLocaleDateString(locale === "en" ? "en-GB" : "el-GR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <p role="status" style={{ margin: "0.75rem 0 0", padding: "0.625rem 0.875rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)", fontSize: "0.9375rem", lineHeight: 1.5, color: "var(--color-text)" }}>
      {say("Η συνδρομή σου γίνεται", "Your subscription becomes")} <strong>{euro(after)}</strong> {say(`για ${months} μήνες, αντί για ${euro(before)}.`, `for ${months} months, instead of ${euro(before)}.`)}{" "}
      {over ? say("Ισχύει από την ανανέωση.", "It counts from your renewal.") : day
        ? say(`Τώρα δεν πληρώνεις τίποτα. Ισχύει από την ανανέωση, στις ${day}.`, `You pay nothing now. It counts from your renewal, on ${day}.`)
        : say("Στους δωρεάν μήνες δεν πληρώνεις τίποτα.", "You pay nothing in the free months.")}
    </p>
  );
}
