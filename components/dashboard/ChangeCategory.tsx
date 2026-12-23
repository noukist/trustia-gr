// =============================================================
// components/dashboard/ChangeCategory.tsx
// =============================================================
// Another category, chosen by the professional alone. Offers only those
// of the same price group; whatever else stands in the way is decided by
// change_my_category() in migration 046, and then a person helps.
// Saved at once, apart from the other fields of the profile.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { useCategories } from "@/components/CategoriesProvider";
import { changeCategory, type AccountError } from "@/app/actions/account";
import { Link } from "@/i18n/navigation";
import { useSay } from "@/lib/say";

export default function ChangeCategory({ categoryId, tier, onDone }: { categoryId: string; tier: string; onDone: () => void }) {
  const say = useSay();
  const router = useRouter();
  const options = useCategories().filter((c) => c.tier === tier && c.id !== categoryId);
  const [chosen, setChosen] = useState("");
  const [error,  setError]  = useState<AccountError | null>(null);
  const [busy,   start]     = useTransition();

  function save() {
    setError(null);
    start(async () => {
      const result = await changeCategory(chosen).catch(() => ({ ok: false, error: "failed" }) as const);
      if (!result.ok) return setError(result.error);
      router.refresh(); // the page brings the new category; unsaved fields stay as they are
      onDone();
    });
  }

  // A new tab, so that unsaved changes of the profile stay
  const write = <Link href="/contact" target="_blank" style={{ color: "var(--color-primary-text, var(--color-primary))", fontWeight: 700 }}>{say("Γράψε μας", "Write to us")}</Link>;

  return (
    <div style={{ marginTop: "0.75rem", padding: "0.875rem", border: "1px solid var(--color-border)", borderRadius: "8px", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text)" }}>
      <label htmlFor="new-category" style={{ display: "block", fontWeight: 600, marginBottom: "0.375rem" }}>{say("Νέα κατηγορία", "New category")}</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
        <select
          id="new-category" value={chosen} disabled={busy} onChange={(e) => { setChosen(e.target.value); setError(null); }}
          style={{ flex: "1 1 200px", minWidth: 0, padding: "0.625rem 0.75rem", border: "1.5px solid var(--color-border)", borderRadius: "8px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", font: "inherit", fontSize: "1rem" }}
        >
          <option value="">{say("Διάλεξε…", "Choose…")}</option>
          {options.map((c) => <option key={c.id} value={c.id}>{say(c.nameEl, c.nameEn)}</option>)}
        </select>
        {/* type="button": this stands inside the form of the profile */}
        <Button type="button" loading={busy} disabled={!chosen} onClick={save}>{say("Αλλαγή", "Change")}</Button>
      </div>
      <p style={{ margin: "0.625rem 0 0", color: "var(--color-text-muted)" }}>
        {say("Βλέπεις τις κατηγορίες με την ίδια συνδρομή. Για κάποια άλλη:", "These are the categories with the same subscription. For another one:")} {write}.
      </p>
      {error && (
        <p role="alert" style={{ margin: "0.625rem 0 0", fontWeight: 600, color: "var(--color-danger-text, var(--color-danger))" }}>
          {error === "has_history" ? say("Έχεις ήδη ραντεβού ή κριτικές σε αυτή την κατηγορία, και δεν μεταφέρονται σε άλλη δουλειά.", "You already have appointments or reviews in this category, and they do not move to another trade.")
            : error === "other_price" ? say("Αυτή η κατηγορία έχει άλλη συνδρομή.", "That category has another subscription.")
            : error === "too_many" ? say("Άλλαξες τρεις φορές αυτόν τον μήνα.", "You changed it three times this month.")
            : error === "signed_out" ? say("Η σύνδεσή σου έληξε. Συνδέσου ξανά.", "You were signed out. Sign in again.")
            : say("Δεν άλλαξε. Δοκίμασε ξανά.", "It did not change. Please try again.")}{" "}
          {(error === "has_history" || error === "other_price" || error === "too_many") && <>{write}.</>}
        </p>
      )}
    </div>
  );
}
