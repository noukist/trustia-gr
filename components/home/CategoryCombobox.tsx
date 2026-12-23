// =============================================================
// components/home/CategoryCombobox.tsx
// =============================================================
// "Τι χρειάζεσαι;" field of the homepage search. Starts empty, which
// means all services; typing filters the categories, ignoring accents
// and capitals and matching Greek and English names.
//
// Follows the ARIA combobox pattern: arrows move, Enter chooses,
// Escape closes.
// =============================================================

"use client";

import CategoryLabel from "@/components/ui/CategoryLabel";
import { IconText } from "@/components/ui/ServiceIcons";
import { House } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useCategories } from "@/components/CategoriesProvider";
import type { SiteCategory } from "@/lib/categories";
import { normalize } from "@/lib/location";

export default function CategoryCombobox({ value, onChange, locale }: {
  /** Category id, or "" for all services */
  value:    string;
  onChange: (id: string) => void;
  locale:   string;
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
  const matches = categories.filter((c) => !query || normalize(`${c.nameEl} ${c.nameEn}`).includes(query));
  const options = [...(query ? [] : [{ id: "", label: all }]),
                   ...matches.map((c) => ({ id: c.id, label: nameOf(c) }))];

  function choose(next: string) {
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
    if (!query) onChange("");
    else if (matches.length === 1) onChange(matches[0].id);
    setTyped(null);
  }

  function move(to: number) {
    setOpen(true);
    setActive(to);
    document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); move(open ? Math.min(active + 1, options.length - 1) : 0); }
    if (e.key === "ArrowUp")   { e.preventDefault(); move(Math.max(active - 1, 0)); }
    if (e.key === "Escape")    { setOpen(false); setTyped(null); }
    if (e.key === "Enter" && open && options.length === 0) { e.preventDefault(); tellUs(); }
    if (e.key === "Enter" && open && options[active]) { e.preventDefault(); choose(options[active].id); }
  }

  return (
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
        aria-activedescendant={open && (options[active] || options.length === 0) ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={all}
        value={typed ?? (chosen ? nameOf(chosen) : "")}
        onFocus={(e) => { e.target.select(); setActive(0); setOpen(true); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setTyped(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={onKeyDown}
        onBlur={leave}
        style={{ paddingRight: "2.5rem" }}
      />
      <ChevronDown size={18} aria-hidden="true" style={{ position: "absolute", right: "0.875rem", top: "50%", transform: "translateY(-50%)", color: "var(--color-text-muted)", pointerEvents: "none" }} />

      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={en ? "Services" : "Υπηρεσίες"}
          onMouseDown={(e) => e.preventDefault()} // keep the focus, or blur would close the list first
          className="hero-options"
        >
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
              {o.id ? <CategoryLabel id={o.id} size={18}>{o.label}</CategoryLabel> : <IconText icon={House} size={18}>{o.label}</IconText>}
            </li>
          ))}
          {options.length === 0 && (
            <li id={`${id}-0`} role="option" aria-selected="false" data-active onClick={tellUs}>
              {en ? "We do not have this service. Tell us it is missing" : "Δεν έχουμε αυτή την υπηρεσία. Πες μας ότι λείπει"}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
