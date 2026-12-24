// =============================================================
// lib/trades.ts
// =============================================================
// One profile can have several trades (migration 160): category_ids, the
// main one first. The trade that a visitor searched for travels in the
// address, /professional/<name>?trade=painter, up to the phone number and
// the booking, so that a later review knows what it is about (162).
//
// The address without ?trade= stays the only one for Google (canonical).
// =============================================================

/** The trade somebody was found as, or null when they do not do it */
export const tradeOf = (trades: string[], searched: string | null | undefined): string | null =>
  searched && trades.includes(searched) ? searched : null;

/** Link to a profile. With one trade there is nothing to carry along */
export function profileHref(pro: { slug: string | null; category_ids: string[] }, searched?: string | null): string {
  if (!pro.slug) return "#";
  const trade = pro.category_ids.length > 1 ? tradeOf(pro.category_ids, searched) : null;
  return `/professional/${pro.slug}${trade ? `?trade=${encodeURIComponent(trade)}` : ""}`;
}

/** For a query: category_ids contains this one. Used inside .or() */
export const doesTrade = (id: string) => `category_ids.cs.{"${id}"}`;
