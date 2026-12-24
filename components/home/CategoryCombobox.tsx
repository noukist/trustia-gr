// =============================================================
// components/home/CategoryCombobox.tsx
// =============================================================
// "Τι χρειάζεσαι;" field of the homepage search. Starts empty, which
// means all services; typing filters the categories by name and by what
// people call the trade, also in greeklish or with a wrong letter
// (lib/search-words.ts).
//
// With `ownWords` on, text that is no category's name can also be a
// description ("τρέχει νερό κάτω από τον νεροχύτη"): the last option of
// the list asks lib/ai/triage which services fit, and the visitor still
// chooses. A description of a danger gets safety advice instead.
//
// Follows the ARIA combobox pattern: arrows move, Enter chooses,
// Escape closes.
// =============================================================

"use client";

import CategoryLabel from "@/components/ui/CategoryLabel";
import { IconText } from "@/components/ui/ServiceIcons";
import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown, House, Search, TriangleAlert } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useCategories } from "@/components/CategoriesProvider";
import type { SiteCategory } from "@/lib/categories";
import { normalize } from "@/lib/location";
import { findService } from "@/app/actions/triage";
import { ADVICE } from "@/lib/ai/triage/advice";
import { findDanger } from "@/lib/ai/triage/danger";
import { MAX_LETTERS } from "@/lib/ai/triage/guard";
import type { TriageAnswer } from "@/lib/ai/triage/types";
import { suggestServices } from "@/lib/search-words";

/** Value of the option that asks for a match; no category has this id */
const ASK = "?";

export default function CategoryCombobox({ value, onChange, locale, ownWords }: {
  /** Category id, or "" for all services */
  value:    string;
  onChange: (id: string) => void;
  locale:   string;
  /** Offer to match a description with a service */
  ownWords: boolean;
}) {
  const categories = useCategories();
  const router = useRouter();
  const id     = useId();
  const input  = useRef<HTMLInputElement>(null);
  const en     = locale === "en";
  const all    = en ? "All services" : "Όλες οι υπηρεσίες";
  const nameOf = (c: SiteCategory) => (en ? c.nameEn : c.nameEl);

  const [open,   setOpen]   = useState(false);
  const [typed,  setTyped]  = useState<string | null>(null); // null: show the chosen name
  const [active, setActive] = useState(0);

  const chosen  = categories.find((c) => c.id === value);
  const query   = normalize(typed ?? "");
  // A danger ("μυρίζει αέριο στην κουζίνα") goes to the advice, not to the kitchens the words also fit
  const danger  = useMemo(() => !!ownWords && !!findDanger(typed ?? ""), [ownWords, typed]);
  const matches = useMemo(() => !query ? categories : danger ? []
    : suggestServices(query, categories).flatMap((found) => categories.find((c) => c.id === found) ?? []), [query, categories, danger]);

  // The answer to a description. "asking" while it is on its way.
  const [answer, setAnswer] = useState<TriageAnswer | "asking" | "failed" | null>(null);
  const question = useRef(0); // an answer that comes after the text has changed is dropped
  const found    = answer && typeof answer === "object" ? answer : null;
  const fitting  = found?.kind === "services" ? categories.filter((c) => found.categoryIds.includes(c.id))
    .sort((a, b) => found.categoryIds.indexOf(a.id) - found.categoryIds.indexOf(b.id)) : [];

  const options = fitting.length
    ? fitting.map((c) => ({ id: c.id, label: nameOf(c) }))
    : [...(query ? [] : [{ id: "", label: all }]),
       ...matches.map((c) => ({ id: c.id, label: nameOf(c) })),
       ...(ownWords && query.length >= 3 && !matches.length && !answer ? [{ id: ASK, label: en ? "Find the service that fits" : "Βρες ποια υπηρεσία ταιριάζει" }] : [])];

  async function ask() {
    const mine = ++question.current;
    setAnswer("asking");
    const got = await findService(typed ?? "").catch(() => null);
    if (mine !== question.current) return;
    setAnswer(got ?? "failed");
    setActive(0);
    if (got?.kind === "danger") setOpen(false); // the advice below the field must not be covered
  }

  function choose(next: string) {
    if (next === ASK) { void ask(); return; }
    question.current++;
    setAnswer(null);
    onChange(next);
    setTyped(null);
    setOpen(false);
  }

  /** No service has this name: to the field "Which service is missing?", with what they typed */
  function tellUs() {
    router.push(`/services?missing=${encodeURIComponent((typed ?? "").trim())}#missing`);
  }

  /** Leaving the field: text that is exactly one category counts as chosen, an emptied field as "all" */
  function leave() {
    setOpen(false);
    if (typed === null) return;
    question.current++;
    if (answer && found?.kind !== "danger") setAnswer(null);
    if (!query) onChange("");
    else if (matches.length === 1) onChange(matches[0].id);
    setTyped(null);
  }

  function move(to: number) {
    setOpen(true);
    setActive(to);
    document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: "nearest" });
  }

  // Nothing to offer, and no answer on its way
  const unknown = options.length === 0 && answer !== "asking" && answer !== "failed";

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); move(open ? Math.min(active + 1, options.length - 1) : 0); }
    if (e.key === "ArrowUp")   { e.preventDefault(); move(Math.max(active - 1, 0)); }
    if (e.key === "Escape")    { setOpen(false); setTyped(null); }
    if (e.key === "Enter" && answer === "asking") { e.preventDefault(); return; } // not a search yet
    if (e.key === "Enter" && open && unknown) { e.preventDefault(); tellUs(); }
    if (e.key === "Enter" && open && options[active]) { e.preventDefault(); choose(options[active].id); }
  }

  return (
    <>
      <div style={{ position: "relative" }}>
        <input
          ref={input}
          id={`${id}-input`}
          className="hero-field"
          role="combobox"
          aria-label={en ? "What do you need?" : "Τι χρειάζεσαι;"}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && (options[active] || unknown) ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder={all}
          value={typed ?? (chosen ? nameOf(chosen) : "")}
          onFocus={(e) => { e.target.select(); setActive(0); setOpen(true); }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setTyped(e.target.value); setActive(0); setOpen(true); question.current++; setAnswer(null); }}
          maxLength={MAX_LETTERS}
          onKeyDown={onKeyDown}
          onBlur={leave}
          style={{ paddingRight: "2.5rem" }}
        />
        <ChevronDown size={18} aria-hidden="true" style={{ position: "absolute", right: "0.875rem", top: "50%", transform: "translateY(-50%)", color: "var(--color-text-muted)", pointerEvents: "none" }} />

        {open && (
          <ul
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1} // it scrolls, so Chrome made it a Tab stop, and the focus was lost when it closed
            aria-label={en ? "Services" : "Υπηρεσίες"}
            onMouseDown={(e) => e.preventDefault()} // keep the focus, or blur would close the list first
            className="hero-options"
          >
            {fitting.length > 0 && (
              <li role="presentation" style={{ color: "var(--color-text-muted)", fontSize: "0.8125rem", cursor: "default" }}>
                {en ? "This probably fits:" : "Μάλλον ταιριάζει:"}
                {found?.source === "model" && (en ? " (chosen by AI, it can be wrong)" : " (επιλογή AI, μπορεί να κάνει λάθος)")}
              </li>
            )}
            {options.map((o, i) => (
              <li
                key={o.id || "all"}
                id={`${id}-${i}`}
                role="option"
                aria-selected={o.id === value}
                data-active={i === active || undefined}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.id)}
              >
                {o.id === ASK ? <IconText icon={Search} size={18}>{o.label}</IconText> : o.id ? <CategoryLabel id={o.id} size={18}>{o.label}</CategoryLabel> : <IconText icon={House} size={18}>{o.label}</IconText>}
              </li>
            ))}
            {unknown && (
              <li id={`${id}-0`} role="option" aria-selected="false" data-active onClick={tellUs}>
                {en ? "We do not have this service. Tell us it is missing" : "Δεν έχουμε αυτή την υπηρεσία. Πες μας ότι λείπει"}
              </li>
            )}
            {options.length === 0 && !unknown && (
              <li role="option" aria-selected="false" aria-disabled="true" style={{ color: "var(--color-text-muted)", cursor: "default" }}>
                <span role="status">
                  {answer === "asking" ? (en ? "Looking…" : "Ψάχνουμε…")
                    : (en ? "That did not work. Choose from the list." : "Κάτι δεν πήγε καλά. Διάλεξε από τη λίστα.")}
                </span>
              </li>
            )}
          </ul>
        )}
      </div>

      {ownWords && found?.kind !== "danger" && (
        <p style={{ margin: "0.375rem 0 0", fontSize: "0.8125rem", lineHeight: 1.45, color: "var(--color-text-muted)" }}>
          {en ? "Or say what happened in your own words, without names and phone numbers." : "Ή γράψε τι συμβαίνει με δικά σου λόγια, χωρίς ονόματα και τηλέφωνα."}
        </p>
      )}
      {found?.kind === "danger" && (
        <div role="alert" style={{ marginTop: "0.625rem", padding: "0.875rem", borderRadius: "10px", border: "1.5px solid #B91C1C", background: "#FEF2F2", color: "#7F1D1D", fontSize: "0.9375rem", lineHeight: 1.5 }}>
          <IconText icon={TriangleAlert} size={18}><strong>{en ? "Safety first" : "Πρώτα η ασφάλεια"}</strong></IconText>
          <p style={{ margin: "0.375rem 0 0" }}>{ADVICE[found.danger][en ? "en" : "el"]}</p>
          <p style={{ margin: "0.625rem 0 0", display: "flex", gap: "1rem" }}>
            <a href="tel:112" style={{ color: "inherit", fontWeight: 700 }}>{en ? "Call 112" : "Κλήση 112"}</a>
            <a href="tel:199" style={{ color: "inherit", fontWeight: 700 }}>{en ? "Call 199" : "Κλήση 199"}</a>
          </p>
        </div>
      )}
    </>
  );
}
