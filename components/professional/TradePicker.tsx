// =============================================================
// components/professional/TradePicker.tsx
// =============================================================
// First step of the professional registration: "Τι δουλειά κάνεις;"
//
// More than 50 trades do not fit on a phone, so a search field comes
// first. It understands everyday words, greeklish and small mistakes
// (lib/search-words.ts). Under it stand all the trades by price group,
// for whoever prefers to look.
//
// When nothing fits, the person describes the work in their own words
// and we get a request instead of a profile.
// =============================================================

"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useCategories } from "@/components/CategoriesProvider";
import ObjectPicture from "@/components/three/ObjectPicture";
import Input from "@/components/ui/Input";
import { TIER_ORDER, type SiteCategory, type Tier } from "@/lib/categories";
import { useSay } from "@/lib/say";
import { suggestServices } from "@/lib/search-words";

/** The names of the price groups, as a professional reads them */
export const TIER_LABEL: Record<Tier, [string, string]> = {
  light:       ["Ελαφριές Υπηρεσίες", "Light services"],
  trades:      ["Τεχνικά & Ομορφιά", "Trades and beauty"],
  specialists: ["Ειδικοί", "Specialists"],
};

export default function TradePicker({ chosen, other, error, onChoose, onOther }: {
  /** Id of a category, "other", or "" when nothing is chosen yet */
  chosen:   string;
  /** The person's own words, when `chosen` is "other" */
  other:    string;
  /** What is missing, shown after a press on "Next" */
  error?:   string;
  onChoose: (id: string) => void;
  onOther:  (words: string) => void;
}) {
  const say        = useSay();
  const categories = useCategories();
  const [query, setQuery] = useState("");

  const searching = query.trim() !== "";
  const found = searching
    ? suggestServices(query, categories).flatMap((id) => categories.find((c) => c.id === id) ?? [])
    : [];

  /** "Not in the list": what was searched for is already the beginning of the description */
  function chooseOther() {
    if (!other.trim() && searching && found.length === 0) onOther(query.trim());
    else onChoose("other");
    setQuery("");
  }

  const card = (c: SiteCategory) => (
    <button key={c.id} type="button" className="trade-card" aria-pressed={chosen === c.id} onClick={() => onChoose(c.id)}>
      <i><ObjectPicture name={c.picture} size={64} fluid /></i>
      <span>{say(c.nameEl, c.nameEn)}</span>
    </button>
  );

  return (
    <div>
      <style>{`
        /* On a phone a trade is a low row, two in a line, so that more of them show at once */
        .trade-grid { display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fill, minmax(min(100%, max(45%, 8rem)), 1fr)); }
        .trade-card {
          display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 56px; padding: 0.375rem 0.5rem;
          border: 1.5px solid var(--color-border); border-radius: 10px; background-color: var(--color-bg-elevated);
          color: var(--color-text); font: inherit; font-size: 0.8125rem; font-weight: 500; line-height: 1.25; text-align: left;
          cursor: pointer; transition: border-color 0.15s, background-color 0.15s;
        }
        .trade-card span { min-width: 0; overflow-wrap: anywhere; }
        .trade-card i { display: block; width: 36px; flex-shrink: 0; }
        /* a light tint, so that the teal pictures stay visible */
        .trade-card[aria-pressed="true"] { border-color: var(--color-primary); background-color: var(--color-primary-bg); color: var(--color-primary-text); font-weight: 700; }
        .trade-other { justify-content: center; font-size: 0.9rem; }
        @media (min-width: 640px) {
          .trade-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .trade-grid .trade-card { flex-direction: column; text-align: center; padding: 0.75rem 0.5rem; }
          .trade-grid .trade-card i { width: 64px; }
        }
      `}</style>

      <Input
        id="trade-search" type="search" icon={Search} autoComplete="off" enterKeyHint="search"
        label={say("Γράψε τη δουλειά σου", "Type your trade")}
        placeholder={say("π.χ. υδραυλικός", "e.g. plumber")}
        value={query} error={chosen === "other" ? undefined : error}
        onChange={(e) => setQuery(e.target.value)}
        // One answer left: Enter takes it
        onKeyDown={(e) => { if (e.key === "Enter" && found.length === 1) onChoose(found[0].id); }}
      />
      <p role="status" className="sr-only">
        {searching && (found.length === 0 ? say("Δεν βρέθηκε", "Nothing found") : say(`Βρέθηκαν: ${found.length}`, `Found: ${found.length}`))}
      </p>

      {searching ? (
        <div style={{ margin: "0.875rem 0" }}>
          {found.length > 0
            ? <div className="trade-grid">{found.map(card)}</div>
            : (
              <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
                {say("Δεν το βρήκαμε. Δοκίμασε άλλη λέξη ή πες μας τι κάνεις.", "We did not find it. Try another word, or tell us what you do.")}
              </p>
            )}
        </div>
      ) : TIER_ORDER.map((tier) => (
        <div key={tier} style={{ margin: "1.125rem 0" }}>
          <p style={{ margin: "0 0 0.5rem", fontSize: "0.8rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--color-text-muted)" }}>
            {say(...TIER_LABEL[tier])}
          </p>
          <div className="trade-grid">{categories.filter((c) => c.tier === tier).map(card)}</div>
        </div>
      ))}

      <button type="button" className="trade-card trade-other" aria-pressed={chosen === "other"} onClick={chooseOther}>
        <ObjectPicture name="home" size={40} />
        <span>{say("Δεν βρίσκω την κατηγορία μου", "I can't find my category")}</span>
      </button>

      {chosen === "other" && (
        <div style={{ marginTop: "0.875rem" }} className="ui-field">
          <label htmlFor="trade-other" className="ui-field-label">{say("Πες μας τι δουλειά κάνεις", "Tell us what you do")}</label>
          <textarea
            id="trade-other" rows={3} value={other} aria-invalid={!!error} className="ui-field-input" style={{ resize: "vertical" }}
            placeholder={say("π.χ. Τεχνικός κλιματιστικών ειδικευμένος σε ηλιακά", "e.g. Air conditioning technician, specialised in solar")}
            onChange={(e) => onOther(e.target.value)}
          />
          {error && <p role="alert" className="ui-field-error-msg">{error}</p>}
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0" }}>
            {say("Θα αξιολογήσουμε το αίτημά σου εντός 48 ωρών και θα σε ειδοποιήσουμε.", "We will look at your request within 48 hours and let you know.")}
          </p>
        </div>
      )}
    </div>
  );
}
