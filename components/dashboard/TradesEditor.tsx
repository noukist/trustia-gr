// =============================================================
// components/dashboard/TradesEditor.tsx
// =============================================================
// Dashboard, tab "Profile": the other trades of the professional, and how
// many people found them as what. Saved apart from the rest of the
// profile, through set_my_trades() (migration 160).
// =============================================================

"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import MoreTrades from "@/components/professional/MoreTrades";
import TradesPrice, { type TradesPriceProps } from "@/components/professional/TradesPrice";
import { useCategories } from "@/components/CategoriesProvider";
import { findCategory } from "@/lib/categories";
import { priceWithTrades, saveTrades, type AccountError } from "@/app/actions/account";
import { useSay } from "@/lib/say";

/** The answer of my_trade_finds(): numbers only. No trade = they did not come from a search; no number = fewer than 5 */
export interface TradeFind { category_id: string | null; people: number | null }

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

export default function TradesEditor({ trades, finds }: { trades: string[]; finds: TradeFind[] }) {
  const say = useSay();
  const router = useRouter();
  const all = useCategories();
  const [main, ...saved] = trades;
  const [extra, setExtra] = useState(saved);
  const [state, setState] = useState<"idle" | "saved" | AccountError>("idle");
  const [busy,  start]    = useTransition();
  const [price, setPrice] = useState<TradesPriceProps | null>(null);
  const asked = useRef(0);

  /** The price before they save it. Quick ticks: only the last answer counts */
  async function change(next: string[]) {
    const mine = ++asked.current;
    setExtra(next);
    setState("idle");
    setPrice(null);
    const answer = same(next, saved) ? null : await priceWithTrades(next).catch(() => null);
    if (mine === asked.current) setPrice(answer);
  }

  function save() {
    setState("idle");
    start(async () => {
      const result = await saveTrades(extra).catch(() => ({ ok: false, error: "failed" }) as const);
      setState(result.ok ? "saved" : result.error);
      if (result.ok) router.refresh(); // a new trade may ask for a licence, just below
    });
  }

  const nameOf = (id: string) => { const c = findCategory(all, id); return c ? say(c.nameEl, c.nameEn) : id; };
  const known  = finds.filter((f) => f.category_id !== null).sort((a, b) => (b.people ?? 0) - (a.people ?? 0));
  const others = finds.find((f) => f.category_id === null)?.people ?? null;
  const count  = (people: number | null) => people ?? say("λιγότεροι από 5", "fewer than 5");

  return (
    <section id="trades" style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.5rem", marginTop: "1.25rem", scrollMarginTop: "6rem" }}>
      <MoreTrades main={main} extra={extra} disabled={busy} onChange={change} />
      {price && !same(extra, saved) && <TradesPrice {...price} />}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem", marginTop: "0.875rem" }}>
        <Button type="button" loading={busy} disabled={same(extra, saved)} onClick={save}>{say("Αποθήκευση επαγγελμάτων", "Save trades")}</Button>
        <span role="status" style={{ fontSize: "0.875rem", color: state === "saved" || state === "idle" ? "var(--color-primary-text)" : "var(--color-danger-text)" }}>
          {state === "saved" ? say("Αποθηκεύτηκε", "Saved")
            : state === "too_many" ? say("Τα άλλαξες πολλές φορές σήμερα. Δοκίμασε ξανά αύριο.", "You changed them many times today. Try again tomorrow.")
            : state === "signed_out" ? say("Η σύνδεσή σου έληξε. Συνδέσου ξανά.", "You were signed out. Sign in again.")
            : state !== "idle" && say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
        </span>
      </div>

      {saved.length > 0 && known.length > 0 && (
        <div style={{ marginTop: "1.25rem", paddingTop: "1rem", borderTop: "1px solid var(--color-border)" }}>
          <h3 style={{ margin: "0 0 0.5rem", fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)" }}>{say("Τι έψαχναν όσοι σε βρήκαν", "What people were looking for when they found you")}</h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.9375rem", color: "var(--color-text)" }}>
            {known.map((f) => <li key={f.category_id} style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}><span>{nameOf(f.category_id!)}</span><strong>{count(f.people)}</strong></li>)}
            {others !== null && <li style={{ display: "flex", justifyContent: "space-between", gap: "1rem", color: "var(--color-text-muted)" }}><span>{say("Δεν ξέρουμε (π.χ. από QR ή σύνδεσμο)", "We do not know (e.g. from a QR code or a link)")}</span><strong>{others}</strong></li>}
          </ul>
          <p style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
            {say("Άτομα που είδαν το τηλέφωνό σου ή έστειλαν αίτημα, τους τελευταίους 12 μήνες.", "People who opened your phone number or sent a request, in the last 12 months.")}
          </p>
        </div>
      )}
    </section>
  );
}
