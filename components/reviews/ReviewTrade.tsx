// =============================================================
// components/reviews/ReviewTrade.tsx
// =============================================================
// In a new review of somebody with several trades: "Για: Υδραυλικός", from
// the search or the booking that brought the customer here (migration 162),
// with one press to correct it. When we do not know, or there is only one
// trade, nothing shows and nothing is asked.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { useCategories } from "@/components/CategoriesProvider";
import { findCategory } from "@/lib/categories";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

export default function ReviewTrade({ professionalId, bookingId, value, onChange, disabled }: {
  professionalId: string;
  bookingId:      string | null;
  /** null: leave it to the database, which knows the same */
  value:    string | null;
  onChange: (trade: string) => void;
  disabled: boolean;
}) {
  const say = useSay();
  const all = useCategories();
  const [trades, setTrades] = useState<string[]>([]);
  const [known,  setKnown]  = useState<string | null>(null);
  const [open,   setOpen]   = useState(false);

  useEffect(() => {
    let here = true;
    const supabase = createClient();
    void Promise.all([
      supabase.from("professionals").select("category_ids").eq("id", professionalId).maybeSingle<{ category_ids: string[] }>(),
      supabase.rpc("my_trade_with", { p_professional_id: professionalId, p_booking_id: bookingId }),
    ]).then(([pro, trade]) => {
      if (!here) return;
      setTrades(pro.data?.category_ids ?? []);
      setKnown((trade.data as string | null) ?? null);
    });
    return () => { here = false; };
  }, [professionalId, bookingId]);

  const nameOf = (id: string) => { const c = findCategory(all, id); return c ? say(c.nameEl, c.nameEn) : id; };
  const now = value ?? known;
  if (trades.length < 2 || !now) return null;

  return (
    <div style={{ marginBottom: "1.25rem", fontSize: "0.875rem", color: "var(--color-text)" }}>
      <p style={{ margin: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
        <span>{say("Για:", "For:")} <strong>{nameOf(now)}</strong></span>
        {!open && (
          <button type="button" disabled={disabled} onClick={() => setOpen(true)} style={{ minHeight: "32px", padding: "0 0.25rem", border: "none", background: "none", color: "var(--color-primary-text)", font: "inherit", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>
            {say("Άλλη δουλειά;", "Another job?")}
          </button>
        )}
      </p>
      {open && (
        <div role="group" aria-label={say("Για ποια δουλειά;", "For which job?")} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.5rem" }}>
          {trades.map((id) => (
            <button
              key={id} type="button" disabled={disabled} aria-pressed={id === now} onClick={() => { onChange(id); setOpen(false); }}
              style={{ minHeight: "40px", padding: "0.375rem 0.875rem", borderRadius: "99px", border: `1.5px solid ${id === now ? "var(--color-primary)" : "var(--color-border)"}`, backgroundColor: id === now ? "var(--color-primary-bg)" : "var(--color-bg-elevated)", color: id === now ? "var(--color-primary-text)" : "var(--color-text)", font: "inherit", fontWeight: 600, cursor: "pointer" }}
            >
              {nameOf(id)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
