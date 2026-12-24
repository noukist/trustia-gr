// =============================================================
// components/admin/PricesTab.tsx
// =============================================================
// Admin tab "Τιμές": the subscription prices of each price group this
// person may change. Two steps on purpose: write, then see before and
// after and confirm, because the new price is on the site at once.
//
// Who pays what after a change is decided in migration 042.
// =============================================================

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { savePrices, type Totals } from "@/app/actions/save-prices";
import { TIER_NAME, type Tier } from "@/lib/categories";
import { formatter } from "@/lib/format";
import { savedPercent, type PlanOption } from "@/lib/pricing";

/** "12,5" → 12.5. null when it is not an amount with up to two decimals. */
function amount(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  return /^\d{1,4}(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
}
/** 59.9 → "59,90", as people type it here */
const { price } = formatter(false);
/** The text of a field, without the sign */
const written = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",")); // by hand: no dot for thousands in a field
const totalsOf = (plans: PlanOption[], tier: Tier) => Object.fromEntries(plans.map((p) => [p.id, p.total[tier]])) as Totals;

export default function PricesTab({ plans, tiers }: { plans: PlanOption[]; tiers: Tier[] }) {
  // Kept here, because the form below starts anew after saving
  const [saved, setSaved] = useState<Tier | null>(null);
  return (
    <div className="prices-tab">
      <style>{`
        .prices-tab h2 { margin: 0 0 0.25rem; font-size: 1.25rem; font-weight: 800; }
        .prices-tab h3 { margin: 0 0 1rem; font-size: 1rem; font-weight: 700; }
        .prices-hint { margin: 0; font-size: 0.875rem; line-height: 1.5; color: var(--color-text-muted); }
        .prices-box { background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; padding: 1.25rem; margin: 0 0 1.25rem; }
        .prices-who { margin: 0; padding-left: 1.1rem; list-style: disc; font-size: 0.875rem; line-height: 1.7; }
        .prices-plans { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
        .prices-plans small { display: block; min-height: 1.2em; margin-top: 0.375rem; font-size: 0.8125rem; color: var(--color-text-muted); }
        @media (max-width: 560px) { .prices-plans { grid-template-columns: minmax(0, 1fr); gap: 0.75rem; } }
        .prices-check { margin-top: 1.25rem; padding: 1rem; border: 1.5px solid var(--color-accent); border-radius: 10px; font-size: 0.9375rem; line-height: 1.6; }
        .prices-check p { margin: 0 0 0.25rem; }
        .prices-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
        .prices-error { margin: 1rem 0 0; font-size: 0.875rem; font-weight: 600; color: var(--color-danger); }
        .prices-saved { margin: 1rem 0 0; font-size: 0.875rem; font-weight: 600; color: var(--color-primary-dark); }
      `}</style>

      <div style={{ marginBottom: "1.25rem" }}>
        <h2>Τιμές συνδρομής</h2>
        <p className="prices-hint">Γράφεις το ποσό για όλη την περίοδο, με ΦΠΑ. Αλλάζει αμέσως σε όλο το site.</p>
      </div>

      <section className="prices-box">
        <h3 style={{ marginBottom: "0.5rem" }}>Ποιος πληρώνει τη νέα τιμή</h3>
        <ul className="prices-who">
          <li><b>Νέες εγγραφές και ανανεώσεις:</b> τη νέα τιμή.</li>
          <li><b>Όσοι διάλεξαν πλάνο και δεν πλήρωσαν ακόμα:</b> την τιμή που είδαν τότε.</li>
          <li><b>Όσοι έχουν σταθερή τιμή:</b> αυτή που κρατούν, όσο ανανεώνουν.</li>
          <li><b>Αν η νέα τιμή είναι χαμηλότερη:</b> την παίρνουν όλοι στην επόμενη πληρωμή τους.</li>
        </ul>
      </section>

      {tiers.map((tier) => (
        // The key starts the form anew when its prices change
        <TierPrices key={tier + JSON.stringify(totalsOf(plans, tier))} plans={plans} tier={tier} saved={saved === tier} onSaved={setSaved} />
      ))}
    </div>
  );
}

function TierPrices({ plans, tier, saved: justSaved, onSaved }: { plans: PlanOption[]; tier: Tier; saved: boolean; onSaved: (tier: Tier | null) => void }) {
  const router = useRouter();
  const now = totalsOf(plans, tier);
  const [text,  setText]  = useState(() => Object.fromEntries(plans.map((p) => [p.id, written(p.total[tier])])));
  const [check, setCheck] = useState(false);
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next    = Object.fromEntries(plans.map((p) => [p.id, amount(text[p.id])])) as Record<PlanOption["id"], number | null>;
  const changed = plans.filter((p) => next[p.id] !== now[p.id]);
  // The plans as they would be, to work out the discount
  const draft   = plans.map((p) => ({ ...p, total: { ...p.total, [tier]: next[p.id] ?? 0 } }));

  function look(e: React.FormEvent) {
    e.preventDefault();
    if (plans.some((p) => { const n = next[p.id]; return n === null || n < 1 || n > 2000; })) {
      setError("Γράψε ποσά από 1 € έως 2.000 €, με έως δύο δεκαδικά."); return;
    }
    if (plans.some((p, i) => i > 0 && next[p.id]! / p.months > next[plans[i - 1].id]! / plans[i - 1].months)) {
      setError("Το μεγαλύτερο πλάνο δεν μπορεί να κοστίζει περισσότερο τον μήνα από το μικρότερο."); return;
    }
    setCheck(true);
  }

  async function save() {
    setBusy(true);
    const result = await savePrices(tier, next as Totals, now).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
    setBusy(false);
    setCheck(false);
    if (!result.ok) { setError(result.message); return; }
    onSaved(tier);
    router.refresh();
  }

  return (
    <form onSubmit={look} className="prices-box" noValidate>
      <h3>{TIER_NAME[tier]}</h3>
      <div className="prices-plans">
        {plans.map((p, i) => {
          const n = next[p.id];
          const saved = i > 0 && next[plans[0].id] ? savedPercent(draft, draft[i], tier) : 0;
          return (
            <div key={p.id}>
              <Input id={`price-${tier}-${p.id}`} label={`${p.labelEl} (€)`} inputMode="decimal" autoComplete="off" maxLength={7} disabled={check} value={text[p.id]}
                onChange={(e) => { setText({ ...text, [p.id]: e.target.value }); setError(null); onSaved(null); }} />
              <small>{n ? `${price(Math.round((n / p.months) * 100) / 100)} τον μήνα${saved > 0 ? `, ${saved}% φθηνότερα` : ""}` : ""}</small>
            </div>
          );
        })}
      </div>

      {error && <p role="alert" className="prices-error">{error}</p>}

      {justSaved && <p role="status" className="prices-saved">Οι νέες τιμές αποθηκεύτηκαν και φαίνονται ήδη στο site.</p>}

      {check ? (
        <div className="prices-check" role="group" aria-label="Επιβεβαίωση νέων τιμών">
          {changed.map((p) => <p key={p.id}>{p.labelEl}: από <b>{price(now[p.id])}</b> σε <b>{price(next[p.id]!)}</b></p>)}
          <div className="prices-actions">
            <Button onClick={save} loading={busy}>Ναι, άλλαξε τις τιμές</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setCheck(false)}>Πίσω</Button>
          </div>
        </div>
      ) : changed.length > 0 && (
        <div className="prices-actions">
          <Button type="submit">Συνέχεια</Button>
          <Button variant="ghost" onClick={() => { setText(Object.fromEntries(plans.map((p) => [p.id, written(p.total[tier])]))); setError(null); }}>Άκυρο</Button>
        </div>
      )}
    </form>
  );
}
