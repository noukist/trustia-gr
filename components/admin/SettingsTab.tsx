// =============================================================
// components/admin/SettingsTab.tsx
// =============================================================
// Admin tab: edit platform_settings key-value store.
//
// KNOWN names the settings that something reads, in plain words, and checks
// what is typed. UNUSED are rows from the first version of the database that
// nothing reads: a switch that does nothing misleads, so they are not shown.
// A setting in neither list appears with its raw name and JSON value.
//
// CLIENT COMPONENT — inline editing with save per row.
// =============================================================

"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Save, Settings } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────
interface Setting {
  key:         string;
  value:       unknown;         // JSONB — could be any type
  description: string | null;
}

/** What each setting does. A number unless onOff is set */
const KNOWN: Record<string, { label: string; help: string; unit?: string; min?: number; max?: number; onOff?: true }> = {
  free_trial_months:             { label: "Δωρεάν μήνες", help: "Για κάθε νέο επαγγελματία. Αλλάζει μόνο ο κανόνας: οι σελίδες του site έχουν τον αριθμό γραμμένο στον κώδικα.", unit: "μήνες", min: 0, max: 36 },
  early_free_trial_months:       { label: "Δωρεάν μήνες για τους πρώτους", help: "Όσο υπάρχουν θέσεις. Αλλάζει μόνο ο κανόνας: οι σελίδες του site έχουν τον αριθμό γραμμένο στον κώδικα.", unit: "μήνες", min: 0, max: 36 },
  early_free_trial_limit:        { label: "Πόσοι είναι οι πρώτοι", help: "Οι δοκιμαστικοί επαγγελματίες δεν μετράνε. Αλλάζει μόνο ο κανόνας: οι σελίδες του site έχουν τον αριθμό γραμμένο στον κώδικα.", unit: "επαγγελματίες", min: 0, max: 100000 },
  locked_price_places:           { label: "Σταθερή τιμή για τους πρώτους", help: "Πόσοι πρώτοι που θα πληρώσουν κρατούν την τιμή τους όσο ανανεώνουν. Αλλάζει μόνο ο κανόνας: οι σελίδες του site έχουν τον αριθμό γραμμένο στον κώδικα.", unit: "επαγγελματίες", min: 0, max: 100000 },
  helper_forgive_days:           { label: "Καθυστέρηση που συγχωρεί ένας βοηθός", help: "Για μεγαλύτερη αποφασίζει όποιος μπορεί να δίνει συμφωνίες.", unit: "μέρες", min: 0, max: 365 },
  auto_activate_without_payment: { label: "Το προφίλ βγαίνει αμέσως", help: "Αν το κλείσεις, κάθε νέο προφίλ περιμένει να το ενεργοποιήσει ένας διαχειριστής.", onOff: true },
  grace_period_days:             { label: "Περιθώριο μετά τη λήξη", help: "Πόσες μέρες μένει κάποιος στην αναζήτηση αφού λήξει η συνδρομή του.", unit: "μέρες", min: 0, max: 365 },
  response_deadline_hours:       { label: "Χρόνος για απάντηση σε αίτημα", help: "Μετά το αίτημα κλείνει και ο πελάτης βλέπει άλλους.", unit: "ώρες", min: 1, max: 168 },
  new_member_every:              { label: "Θέση για νέα μέλη", help: "Κάθε πόσα αποτελέσματα μία θέση ανήκει σε κάποιον που γράφτηκε τους τελευταίους 6 μήνες και δεν έχει ακόμα κριτικές. Με 0 δεν υπάρχει τέτοια θέση. Αλλάζει στο site μέσα σε 5 λεπτά.", unit: "αποτελέσματα", min: 0, max: 24 },
  list_push:                     { label: "Ώθηση σε ενεργούς", help: "Στη σειρά των λιστών, για κάθε σημάδι: απαντά γρήγορα, πρόσφατη κριτική από δουλειά, πλήρες προφίλ, πελάτες από το QR του. Μετράνε έως τρία. Με 0 μετράνε μόνο οι κριτικές. Αλλάζει μέσα σε μία ώρα.", unit: "εκατοστά του αστεριού", min: 0, max: 10 },
  first_review_links:            { label: "Πρώτες κριτικές από παλιούς πελάτες", help: "Πόσους παλιούς πελάτες μπορεί να ρωτήσει κάθε επαγγελματίας. Με 0 δεν ρωτάει κανέναν.", unit: "πελάτες", min: 0, max: 20 },
  review_edit_days:              { label: "Διόρθωση κριτικής", help: "Για τόσες μέρες ο πελάτης διορθώνει την κριτική του, όσες φορές θέλει, και φαίνεται «διορθώθηκε».", unit: "μέρες", min: 1, max: 365 },
  review_change_months:          { label: "Αλλαγή κριτικής αργότερα", help: "Μετά τις μέρες της διόρθωσης, κάθε πόσους μήνες αλλάζει ο πελάτης την κριτική του. Αν τη σβήσει, περιμένει το ίδιο για νέα.", unit: "μήνες", min: 1, max: 60 },
  many_reviews_day:              { label: "Πολλές κριτικές μαζί", help: "Όταν ένας επαγγελματίας πάρει τόσες μέσα σε 24 ώρες, μπαίνει μία αναφορά για να το δεις. Δεν κρύβεται τίποτα. Με 0 δεν ειδοποιεί.", unit: "κριτικές", min: 0, max: 1000 },
  first_reviews_until:           { label: "Πότε παύουν να μετράνε οι πρώτες κριτικές", help: "Μόλις μαζευτούν τόσες κριτικές από κρατήσεις και τηλέφωνα. Φαίνονται ακόμα, αλλά δεν αλλάζουν τα αστέρια. Με 0 δεν μετράνε ποτέ.", unit: "κριτικές", min: 0, max: 1000 },
  phone_review_days:             { label: "Μήνυμα για κριτική μετά το τηλέφωνο", help: "Πόσες μέρες αφού κάποιος δει ένα τηλέφωνο. Ένα μήνυμα, μία φορά. Με 0 δεν στέλνεται.", unit: "μέρες", min: 0, max: 30 },
  disagreements_to_pause:        { label: "Πόσες διαφωνίες σε ειδοποιούν αμέσως", help: "Με πόσους διαφορετικούς πελάτες διαφώνησε κάποιος για το αν έγινε η δουλειά. Τότε το βλέπεις πρώτο στη λίστα και αποφασίζεις. Με 0 δεν ειδοποιεί ποτέ.", unit: "πελάτες", min: 0, max: 100 },
  disagreements_days:            { label: "Σε πόσες μέρες", help: "Μετράνε οι διαφωνίες των τελευταίων ημερών.", unit: "μέρες", min: 1, max: 90 },
  disagreements_auto_stop:       { label: "Να σταματούν τα αιτήματα μόνα τους", help: "Κλειστό: αποφασίζει πάντα άνθρωπος. Ανοιχτό: τα νέα αιτήματα σταματούν μέχρι να το δεις. Πρόσεξε, μερικοί ψεύτικοι πελάτες θα μπορούσαν να σταματήσουν έναν σωστό επαγγελματία.", onOff: true },
};
const UNUSED = new Set([
  "auto_deactivate_enabled", "auto_deactivate_days", "payment_alert_days", "max_categories_per_professional",
  "second_category_discount", "max_portfolio_photos", "max_review_photos", "max_invitation_links_month",
  "vacation_max_days", "maintenance_mode", "maintenance_message",
]);

/** The known ones in the order above, then any other */
const place = (key: string) => { const i = Object.keys(KNOWN).indexOf(key); return i < 0 ? Infinity : i; };

interface SettingsTabProps {
  settings: Setting[];
}

// ── Component ──────────────────────────────────────────────────
export default function SettingsTab({ settings: all }: SettingsTabProps) {
  const initial = all.filter((s) => !UNUSED.has(s.key)).sort((a, b) => place(a.key) - place(b.key) || a.key.localeCompare(b.key));
  // editing[key] = current draft string value
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [saving,  setSaving]  = useState<Record<string, boolean>>({});
  const [saved,   setSaved]   = useState<Record<string, boolean>>({});
  const [errors,  setErrors]  = useState<Record<string, string>>({});

  const supabase = createClient();

  function getDraft(key: string, originalValue: unknown): string {
    if (key in editing) return editing[key];
    // Format the original value as JSON string for display
    if (typeof originalValue === "string") return originalValue;
    return JSON.stringify(originalValue, null, 2);
  }

  function setDraft(key: string, val: string) {
    setEditing((prev) => ({ ...prev, [key]: val }));
    // Clear saved/error indicators when editing
    setSaved((prev) => ({ ...prev, [key]: false }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  }

  async function saveKey(key: string, originalValue: unknown) {
    const draft = getDraft(key, originalValue);

    // A setting keeps its kind. The database counts with the numbers, so a word
    // in the free months would stop every new registration.
    const text = draft.trim();
    let parsedValue: unknown = draft;
    let wrong = "";
    if (typeof originalValue === "number") {
      parsedValue = Number(text);
      if (!/^\d+(\.\d+)?$/.test(text)) wrong = "Γράψε έναν αριθμό, από 0 και πάνω.";
    } else if (typeof originalValue === "boolean") {
      parsedValue = text === "true";
      if (text !== "true" && text !== "false") wrong = "Γράψε true για ναι ή false για όχι.";
    } else if (typeof originalValue !== "string") {
      try { parsedValue = JSON.parse(draft); } catch { wrong = "Δεν είναι σωστό JSON."; }
    }
    if (wrong) {
      setErrors((prev) => ({ ...prev, [key]: `${wrong} Δεν αποθηκεύτηκε.` }));
      return;
    }

    // The database reads these as whole numbers: anything else would break registration or bookings
    const known = KNOWN[key];
    if (known && !known.onOff) {
      const min = known.min ?? 0, max = known.max ?? Infinity;
      if (!Number.isInteger(parsedValue) || (parsedValue as number) < min || (parsedValue as number) > max) {
        setErrors((prev) => ({ ...prev, [key]: `Γράψε έναν ακέραιο αριθμό από ${min} έως ${max}.` }));
        return;
      }
    }

    setSaving((prev) => ({ ...prev, [key]: true }));

    // .select() returns the written row, so a write the rules ignored is not reported as saved
    const { data, error } = await supabase
      .from("platform_settings")
      .update({ value: parsedValue, updated_at: new Date().toISOString() })
      .eq("key", key)
      .select("key");

    if (error || !data?.length) {
      setErrors((prev) => ({ ...prev, [key]: error?.message ?? "Δεν αποθηκεύτηκε. Δεν έχεις δικαίωμα για αυτό." }));
    } else {
      setSaved((prev) => ({ ...prev, [key]: true }));
      // Clear the saved indicator after 2s
      setTimeout(() => setSaved((prev) => ({ ...prev, [key]: false })), 2000);
    }

    setSaving((prev) => ({ ...prev, [key]: false }));
  }

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.25rem" }}>
          Ρυθμίσεις Πλατφόρμας
        </h2>
        <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: 0 }}>
          Κάθε αλλαγή ισχύει αμέσως για όλο το site.
        </p>
      </div>

      {initial.length === 0 ? (
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            padding:         "3rem",
            textAlign:       "center",
            color:           "var(--color-text-muted)",
          }}
        >
          <Settings size={32} style={{ margin: "0 auto 0.75rem", opacity: 0.35 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Οι ρυθμίσεις δεν φορτώθηκαν. Άνοιξε ξανά τη σελίδα.</p>
        </div>
      ) : (
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            overflow:        "hidden",
          }}
        >
          {initial.map((s, idx) => {
            const isLast  = idx === initial.length - 1;
            const draft   = getDraft(s.key, s.value);
            const known   = Object.hasOwn(KNOWN, s.key) ? KNOWN[s.key] : undefined;
            const helpId  = `setting-${s.key}-help`;
            const isMulti = draft.includes("\n") || draft.length > 60;

            return (
              <div
                key={s.key}
                style={{
                  padding:      "1.125rem 1.5rem",
                  borderBottom: isLast ? "none" : "1px solid var(--color-border)",
                  display:      "flex",
                  gap:          "1rem",
                  alignItems:   "flex-start",
                  flexWrap:     "wrap",
                }}
              >
                {/* Key + description */}
                <div style={{ minWidth: "220px", flex: "0 0 220px" }}>
                  <p
                    style={{
                      margin:     "0 0 0.2rem",
                      fontFamily: known ? "inherit" : "monospace",
                      fontSize:   known ? "0.9375rem" : "0.8375rem",
                      fontWeight: 700,
                      color:      "var(--color-text)",
                    }}
                  >
                    <label htmlFor={`setting-${s.key}`}>{known?.label ?? s.key}</label>
                  </p>
                  {(known?.help ?? s.description) && (
                    <p id={helpId} style={{ margin: 0, fontSize: "0.775rem", color: "var(--color-text-muted)", lineHeight: 1.4 }}>
                      {known?.help ?? s.description}
                    </p>
                  )}
                </div>

                {/* Value editor */}
                <div style={{ flex: 1, minWidth: "180px" }}>
                  {known?.onOff ? (
                    <input
                      id={`setting-${s.key}`}
                      type="checkbox"
                      role="switch"
                      aria-describedby={helpId}
                      checked={draft === "true"}
                      onChange={(e) => setDraft(s.key, String(e.target.checked))}
                      style={{ width: "22px", height: "22px", accentColor: "var(--color-primary)", cursor: "pointer" }}
                    />
                  ) : isMulti ? (
                    <textarea
                      id={`setting-${s.key}`}
                      value={draft}
                      onChange={(e) => setDraft(s.key, e.target.value)}
                      rows={3}
                      style={{
                        width:        "100%",
                        boxSizing:    "border-box",
                        padding:      "0.5rem 0.75rem",
                        border:       `1.5px solid ${errors[s.key] ? "var(--color-danger-text)" : "var(--color-border)"}`,
                        borderRadius: "8px",
                        fontFamily:   "monospace",
                        fontSize:     "0.825rem",
                        outline:      "none",
                        resize:       "vertical",
                      }}
                    />
                  ) : (
                    <>
                    <input
                      id={`setting-${s.key}`}
                      type="text"
                      inputMode={known ? "numeric" : undefined}
                      aria-describedby={helpId}
                      value={draft}
                      onChange={(e) => setDraft(s.key, e.target.value)}
                      style={{
                        width:        known ? "7rem" : "100%",
                        boxSizing:    "border-box",
                        padding:      "0.5rem 0.75rem",
                        border:       `1.5px solid ${errors[s.key] ? "var(--color-danger-text)" : "var(--color-border)"}`,
                        borderRadius: "8px",
                        fontFamily:   known ? "inherit" : "monospace",
                        fontSize:     known ? "0.9375rem" : "0.825rem",
                      }}
                    />
                    {known?.unit && <span style={{ marginLeft: "0.5rem", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>{known.unit}</span>}
                    </>
                  )}
                  {errors[s.key] && (
                    <p role="alert" style={{ margin: "0.25rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
                      {errors[s.key]}
                    </p>
                  )}
                </div>

                {/* Save button */}
                <button
                  type="button"
                  aria-label={`Αποθήκευση: ${known?.label ?? s.key}`}
                  onClick={() => saveKey(s.key, s.value)}
                  disabled={saving[s.key]}
                  style={{
                    display:         "flex",
                    alignItems:      "center",
                    gap:             "0.35rem",
                    padding:         "0.45rem 0.875rem",
                    backgroundColor: saved[s.key] ? "var(--color-success-bg)" : "var(--color-primary-fill)",
                    color:           saved[s.key] ? "var(--color-success-text)" : "#fff",
                    border:          "none",
                    borderRadius:    "8px",
                    fontFamily:      "inherit",
                    fontSize:        "0.8rem",
                    fontWeight:      700,
                    cursor:          saving[s.key] ? "not-allowed" : "pointer",
                    opacity:         saving[s.key] ? 0.65 : 1,
                    flexShrink:      0,
                    transition:      "background-color 0.2s, color 0.2s",
                  }}
                >
                  <Save size={14} aria-hidden="true" />
                  {saving[s.key] ? "Αποθηκεύεται…" : saved[s.key] ? "Αποθηκεύτηκε" : "Αποθήκευση"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
