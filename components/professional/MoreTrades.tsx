// =============================================================
// components/professional/MoreTrades.tsx
// =============================================================
// "Κάνεις και κάτι άλλο;": the other trades of a professional, besides the
// main one. As many as they like. Used in the registration and in the
// dashboard; the page around it saves them with set_my_trades() (160).
// =============================================================

"use client";

import { Plus, X } from "lucide-react";
import { useCategories } from "@/components/CategoriesProvider";
import { RELATED_TRADES } from "@/lib/related-trades";
import { TIER_ORDER, findCategory, type Tier } from "@/lib/categories";
import { useSay } from "@/lib/say";

const GROUPS: Record<Tier, [string, string]> = { light: ["Ελαφριές υπηρεσίες", "Light services"], trades: ["Τεχνικοί και ομορφιά", "Trades and beauty"], specialists: ["Ειδικοί", "Specialists"] };

export default function MoreTrades({ main, extra, onChange, disabled = false }: {
  main:     string;
  extra:    string[];
  onChange: (extra: string[]) => void;
  disabled?: boolean;
}) {
  const say  = useSay();
  const all  = useCategories();
  const free = all.filter((c) => c.id !== main && !extra.includes(c.id));
  // One press adds them, nothing is ticked beforehand. A trade that is switched off is not in `free`
  const related = (RELATED_TRADES[main] ?? []).flatMap((id) => free.find((c) => c.id === id) ?? []);

  return (
    <div>
      <label htmlFor="more-trades" style={{ display: "block", fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
        {say("Κάνεις και κάτι άλλο;", "Do you do anything else?")}
      </label>
      <p style={{ margin: "0.25rem 0 0.625rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say("Βάλε όσα επαγγέλματα κάνεις. Θα σε βρίσκουν σε όλα.", "Add every trade you do. People will find you in all of them.")}
      </p>

      {extra.length > 0 && (
        <ul style={{ listStyle: "none", margin: "0 0 0.625rem", padding: 0, display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {extra.map((id) => {
            const category = findCategory(all, id);
            const name = category ? say(category.nameEl, category.nameEn) : id;
            return (
              <li key={id}>
                <button
                  type="button" disabled={disabled} aria-label={say(`Αφαίρεση: ${name}`, `Remove: ${name}`)}
                  onClick={() => onChange(extra.filter((x) => x !== id))}
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem", minHeight: "44px", padding: "0.375rem 0.875rem", borderRadius: "99px", border: "1.5px solid var(--color-primary)", backgroundColor: "var(--color-primary-bg)", color: "var(--color-primary-text)", font: "inherit", fontSize: "0.875rem", fontWeight: 600, cursor: "pointer" }}
                >
                  {name}<X size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {related.length > 0 && (
        <div role="group" aria-labelledby="related-trades" style={{ marginBottom: "0.75rem" }}>
          <p id="related-trades" style={{ margin: "0 0 0.375rem", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-muted)" }}>
            {say("Ταιριάζουν με το επάγγελμά σου. Πάτα όποιο κάνεις:", "These go with your trade. Press the ones you do:")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            {related.map((c) => (
              <button
                key={c.id} type="button" disabled={disabled} aria-label={say(`Προσθήκη: ${c.nameEl}`, `Add: ${c.nameEn}`)}
                onClick={() => onChange([...extra, c.id])}
                style={{ display: "inline-flex", alignItems: "center", gap: "0.375rem", minHeight: "44px", padding: "0.375rem 0.875rem", borderRadius: "99px", border: "1.5px dashed var(--color-border)", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", font: "inherit", fontSize: "0.875rem", fontWeight: 600, cursor: "pointer" }}
              >
                <Plus size={15} aria-hidden="true" />{say(c.nameEl, c.nameEn)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* The phone's own list: long, but quick to scroll and always readable */}
      <select
        id="more-trades" value="" disabled={disabled}
        onChange={(e) => { if (e.target.value) onChange([...extra, e.target.value]); }}
        style={{ width: "100%", padding: "0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", font: "inherit", fontSize: "1rem" }}
      >
        <option value="">{say("Πρόσθεσε επάγγελμα…", "Add a trade…")}</option>
        {TIER_ORDER.map((tier) => (
          <optgroup key={tier} label={say(...GROUPS[tier])}>
            {free.filter((c) => c.tier === tier).map((c) => <option key={c.id} value={c.id}>{say(c.nameEl, c.nameEn)}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
