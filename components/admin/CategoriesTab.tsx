// =============================================================
// components/admin/CategoriesTab.tsx
// =============================================================
// Admin tab "Κατηγορίες": add a category, change its names, price
// group and picture, or switch it off. What is saved here appears
// everywhere at once: search, registration, prices, city pages.
//
// The requests of professionals who did not find their trade at
// registration are shown above the list.
// =============================================================

"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import ObjectPicture from "@/components/three/ObjectPicture";
import { saveCategory, type CategoryInput } from "@/app/actions/save-category";
import { TIER_NAME, TIER_ORDER, categoryId, pictureOf, type CategoryRow, type Tier } from "@/lib/categories";
import { PICTURES } from "@/lib/categoryPictures";
import MissingServices, { type MissingServiceRow } from "@/components/admin/MissingServices";
import { normalize } from "@/lib/location";
import { usePlans } from "@/components/PlansProvider";
import { annualOf } from "@/lib/pricing";
import { formatter } from "@/lib/format";

export interface CategoryRequest {
  id:         string;
  name:       string;
  message:    string;
  created_at: string;
}

const EMPTY: CategoryInput = { nameEl: "", nameEn: "", tier: "trades", picture: "", active: true, booking: false };

export default function CategoriesTab({ rows: initial, counts, requests, missing, canAdd, canMoveTier }: {
  /** Every category this person may change, switched off ones too */
  rows:     CategoryRow[];
  /** Professionals per category id */
  counts:   Record<string, number>;
  requests: CategoryRequest[];
  /** What visitors did not find */
  missing:  MissingServiceRow[];
  /** A new category needs the right in all categories */
  canAdd:      boolean;
  /** The price group decides the price: Global admin only */
  canMoveTier: boolean;
}) {
  const yearly = annualOf(usePlans());
  const [rows,   setRows]   = useState(initial);
  const [draft,  setDraft]  = useState<CategoryInput | null>(null);
  const [find,   setFind]   = useState("");
  const [busy,   setBusy]   = useState(false);
  const [error,  setError]  = useState<string | null>(null);
  const [saved,  setSaved]  = useState<CategoryRow | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const edit = (next: Partial<CategoryInput>) => { setDraft((d) => d && { ...d, ...next }); setError(null); };

  function open(next: CategoryInput) {
    setDraft(next);
    setFind("");
    setError(null);
    setSaved(null);
    // After the form is on the page
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      form.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    const result = await saveCategory(draft).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
    setBusy(false);
    if (!result.ok) { setError(result.message); return; }
    const { row } = result;
    setRows((all) => (all.some((r) => r.id === row.id) ? all.map((r) => (r.id === row.id ? row : r)) : [...all, row]));
    setSaved(row);
    setDraft(null);
  }

  const wanted   = normalize(find);
  const pictures = Object.entries(PICTURES).filter(([, label]) => !wanted || normalize(label).includes(wanted));
  const before   = draft?.id ? rows.find((r) => r.id === draft.id) : undefined;

  return (
    <div>
      <style>{`
        .cats-top { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1.5rem; }
        .cats h2 { margin: 0 0 0.25rem; font-size: 1.25rem; font-weight: 800; }
        .cats h3 { margin: 0 0 0.75rem; font-size: 1rem; font-weight: 700; }
        .cats-hint { margin: 0; font-size: 0.875rem; line-height: 1.5; color: var(--color-text-muted); }
        .cats-box { background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; padding: 1.25rem; margin-bottom: 1.5rem; scroll-margin-top: 80px; }
        .cats-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 1rem; }
        .cats fieldset { border: 0; margin: 1.25rem 0 0; padding: 0; min-width: 0; }
        .cats legend { padding: 0; margin-bottom: 0.5rem; font-size: 0.875rem; font-weight: 600; }
        .cats-tier { display: flex; align-items: flex-start; gap: 0.625rem; padding: 0.75rem; border: 1.5px solid var(--color-border); border-radius: 10px; cursor: pointer; font-size: 0.875rem; }
        .cats-tier:has(input:checked), .cats-pick:has(input:checked) { border-color: var(--color-primary); background: var(--color-primary-bg); }
        .cats-tier:has(input:focus-visible), .cats-pick:has(input:focus-visible) { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        .cats input[type="radio"], .cats input[type="checkbox"] { width: 18px; height: 18px; margin: 1px 0 0; flex-shrink: 0; accent-color: var(--color-primary); }
        .cats-tier small, .cats-row small { display: block; font-size: 0.75rem; color: var(--color-text-muted); }
        .cats-picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 0.5rem; max-height: 340px; overflow-y: auto; margin-top: 0.625rem; padding: 4px; }
        .cats-pick { position: relative; display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.5rem 0.25rem; border: 1.5px solid var(--color-border); border-radius: 10px; cursor: pointer; font-size: 0.75rem; line-height: 1.25; text-align: center; }
        .cats-pick input[type="radio"] { position: absolute; opacity: 0; }
        .cats-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 0.5rem; margin-bottom: 1.75rem; }
        .cats-row { display: flex; align-items: center; gap: 0.75rem; width: 100%; padding: 0.5rem 0.75rem; background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 10px; font: inherit; font-size: 0.875rem; text-align: left; color: var(--color-text); cursor: pointer; }
        .cats-row:hover { border-color: var(--color-primary); }
        .cats-row b { display: block; font-weight: 600; }
        .cats-row[data-off] { background: var(--color-bg-light); }
        .cats-row[data-off] img { opacity: 0.4; }
        .cats-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-top: 1.25rem; }
      `}</style>

      <div className="cats">
        <div className="cats-top">
          <div>
            <h2>Κατηγορίες</h2>
            <p className="cats-hint">Ό,τι αποθηκεύεις εδώ φαίνεται σε αναζήτηση, εγγραφή, τιμές και σελίδες πόλεων.</p>
          </div>
          {!draft && canAdd && <Button icon={Plus} onClick={() => open(EMPTY)}>Νέα κατηγορία</Button>}
        </div>

        {saved && (
          <p role="status" className="cats-box" style={{ fontSize: "0.9375rem" }}>
            <b>Η κατηγορία «{saved.name_el}» αποθηκεύτηκε.</b>{" "}
            {saved.active
              ? <a href={`/services?category=${saved.id}`} target="_blank" rel="noreferrer" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>Δες τη σελίδα της</a>
              : "Είναι κλειστή και δεν φαίνεται στο site."}
          </p>
        )}

        {/* ── Form: new or change ── */}
        {draft && (
          <form ref={form} onSubmit={save} className="cats-box" noValidate>
            <h3>{before ? `Αλλαγή: ${before.name_el}` : "Νέα κατηγορία"}</h3>
            <div className="cats-two">
              <Input id="cat-el" label="Όνομα στα ελληνικά" placeholder="π.χ. Φωτογράφος" maxLength={60} value={draft.nameEl} onChange={(e) => edit({ nameEl: e.target.value })} />
              <Input id="cat-en" label="Όνομα στα αγγλικά" placeholder="π.χ. Photographer" maxLength={60} value={draft.nameEn} onChange={(e) => edit({ nameEn: e.target.value })} />
            </div>
            <p className="cats-hint" style={{ marginTop: "0.5rem", overflowWrap: "anywhere" }}>
              Διεύθυνση: trustia.gr/services?category={draft.id ?? (categoryId(draft.nameEn) || "…")}
              {draft.id && " (δεν αλλάζει, για να δουλεύουν οι παλιοί σύνδεσμοι)"}
            </p>

            <fieldset>
              <legend>Ομάδα τιμής</legend>
              <div className="cats-two">
                {TIER_ORDER.map((tier) => (
                  <label key={tier} className="cats-tier">
                    <input type="radio" name="tier" checked={draft.tier === tier} disabled={!!draft.id && !canMoveTier} onChange={() => edit({ tier })} />
                    <span>{TIER_NAME[tier]}<small>{formatter(false).price(yearly.perMonth[tier])} τον μήνα στο ετήσιο</small></span>
                  </label>
                ))}
              </div>
              {draft.id && !canMoveTier && (
                <p className="cats-hint" style={{ marginTop: "0.5rem" }}>Η ομάδα τιμής καθορίζει την τιμή, γι’ αυτό την αλλάζει μόνο ο Global admin.</p>
              )}
              {before && before.tier !== draft.tier && (
                <p className="cats-hint" style={{ marginTop: "0.5rem" }}>Η νέα τιμή ισχύει για όσους εγγραφούν από εδώ και πέρα.</p>
              )}
            </fieldset>

            <fieldset>
              <legend>Εικονίδιο{draft.picture && `: ${PICTURES[draft.picture] ?? ""}`}</legend>
              <Input id="cat-find" type="search" aria-label="Ψάξε εικονίδιο" placeholder="Ψάξε, π.χ. αυτοκίνητο" value={find} onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); /* searching must not save */ }} />
              <div className="cats-picks">
                {pictures.map(([name, label]) => (
                  <label key={name} className="cats-pick">
                    <input type="radio" name="picture" checked={draft.picture === name} onChange={() => edit({ picture: name })} />
                    <ObjectPicture name={name} size={64} />
                    {label}
                  </label>
                ))}
              </div>
              {pictures.length === 0 && <p className="cats-hint">Δεν υπάρχει εικονίδιο με αυτό το όνομα.</p>}
            </fieldset>

            {draft.id && (
              <label style={{ display: "flex", gap: "0.625rem", marginTop: "1.25rem", fontSize: "0.875rem", cursor: "pointer" }}>
                <input type="checkbox" checked={draft.active} onChange={(e) => edit({ active: e.target.checked })} />
                <span>
                  <b>Φαίνεται στο site</b>
                  <span className="cats-hint" style={{ display: "block", fontSize: "0.75rem" }}>Αν την κλείσεις, δεν μπορεί να τη διαλέξει κανείς. Τα προφίλ που έχει ήδη μένουν.</span>
                </span>
              </label>
            )}

            <label style={{ display: "flex", gap: "0.625rem", marginTop: "1.25rem", fontSize: "0.875rem", cursor: "pointer" }}>
              <input type="checkbox" checked={draft.booking} onChange={(e) => edit({ booking: e.target.checked })} />
              <span>
                <b>Δέχεται online ραντεβού</b>
                <span className="cats-hint" style={{ display: "block", fontSize: "0.75rem" }}>Κλειστό: ο πελάτης βλέπει μόνο το τηλέφωνο. Ανοιχτό: κλείνει και από το site, σε όσους επαγγελματίες το έχουν διαλέξει. Όσα ραντεβού υπάρχουν ήδη συνεχίζουν κανονικά.</span>
              </span>
            </label>

            {error && <p role="alert" style={{ margin: "1rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger-text)" }}>{error}</p>}
            <div className="cats-actions">
              <Button type="submit" loading={busy}>{draft.id ? "Αποθήκευση" : "Δημιουργία κατηγορίας"}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>Άκυρο</Button>
            </div>
          </form>
        )}

        {/* ── From the field under the list of services ── */}
        {canAdd && <MissingServices rows={missing} onCreate={(nameEl) => open({ ...EMPTY, nameEl })} />}

        {/* ── Requests from the registration ── */}
        {requests.length > 0 && (
          <section className="cats-box">
            <h3>Δεν βρήκαν την κατηγορία τους</h3>
            {requests.map((r) => (
              <div key={r.id} style={{ borderTop: "1px solid var(--color-border)", padding: "0.75rem 0" }}>
                <p className="cats-hint">{r.name}, {formatter(false).short(r.created_at)}</p>
                <p style={{ margin: "0.25rem 0 0", fontSize: "0.9375rem", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{r.message}</p>
              </div>
            ))}
          </section>
        )}

        {/* ── Everything there is, by price group ── */}
        {TIER_ORDER.map((tier) => {
          const list = rows.filter((r) => r.tier === tier).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
          if (!list.length) return null;
          return (
            <section key={tier}>
              <h3>{TIER_NAME[tier]} ({list.filter((r) => r.active).length})</h3>
              <div className="cats-list">
                {list.map((r) => (
                  <button key={r.id} type="button" className="cats-row" data-off={r.active ? undefined : ""}
                    onClick={() => open({ id: r.id, nameEl: r.name_el, nameEn: r.name_en ?? "", tier: r.tier as Tier, picture: pictureOf(r), active: r.active, booking: r.online_booking })}>
                    <ObjectPicture name={pictureOf(r)} size={44} />
                    <span style={{ minWidth: 0 }}>
                      <b>{r.name_el}</b>
                      <small>{r.active ? `${r.name_en}, ${counts[r.id] ?? 0} επαγγελματίες${r.online_booking ? ", με ραντεβού" : ""}` : "Κλειστή"}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
