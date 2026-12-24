// =============================================================
// components/areas/AreaPicker.tsx
// =============================================================
// "Where do you go?": the places a professional serves. Used by the
// registration and by the dashboard (AreasEditor), which save them.
//
// HOW IT WORKS, made for a thumb on a phone
//   • One press on a side ("Δυτική Θεσσαλονίκη") picks all of it.
//   • "Περιοχές" opens it, to take out what is too far.
//   • Typing finds one place at once, in Greek or Latin letters.
//   • When nothing is chosen yet, the side of their own base is offered.
// Only areas are kept; a side is a quick way to press many of them.
// The places are in lib/regions.ts.
// =============================================================

"use client";

import { useId, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { Check, ChevronDown, MapPin, Minus, Plus, Search } from "lucide-react";
import { useSay } from "@/lib/say";
import { findAreas, whereIs } from "@/lib/area-choice";
import { areasOfPlace } from "@/lib/areas";
import { placeName } from "@/lib/places";
import { areasIn, REGIONS, type Area, type Municipality } from "@/lib/regions";

interface Props {
  chosen:   Set<string>;
  onChange: (next: Set<string>) => void;
  /** Where the professional is based: decides what is offered first */
  base?:    { city: string | null; lat: number | null; lng: number | null };
  /** Inside a longer form: the full list opens with a press */
  short?:   boolean;
}

/** One row of the list: a side of a big city, or a whole smaller city */
interface Part { id: string; name: string; municipalities: Municipality[] }
interface Tab { id: string; name: string; parts: Part[] }

const BIG = REGIONS.filter((r) => r.sides.length > 0);
const TABS: Tab[] = [
  ...BIG.map((r) => ({ id: r.id, name: r.name, parts: r.sides })),
  { id: "other", name: "Άλλες πόλεις", parts: REGIONS.filter((r) => r.sides.length === 0) },
];

export default function AreaPicker({ chosen, onChange, base, short = false }: Props) {
  const say    = useSay();
  const locale = useLocale();
  const uid    = useId();
  const name   = (text: string) => placeName(text, locale);

  /** The row that the base of the professional lies in */
  const home = useMemo(() => {
    const [first] = base ? areasOfPlace({ name: base.city ?? "", lat: base.lat, lng: base.lng }) : [];
    return TABS.flatMap((tab) => tab.parts.map((part) => ({ tab, part })))
      .find(({ part }) => areasIn(part).some((a) => a.id === first));
  }, [base]);

  const [pickedTab, setPickedTab] = useState<string | null>(null);
  const [open, setOpen]           = useState<string | null>(null);
  const [typed, setTyped]         = useState("");
  const [full, setFull]           = useState(!short);

  // Until they press a tab: where they have areas already, else where they are based
  const withAreas = TABS.find((t) => t.parts.some((p) => areasIn(p).some((a) => chosen.has(a.id))));
  const tab   = TABS.find((t) => t.id === pickedTab) ?? withAreas ?? home?.tab ?? TABS[0];
  const found = findAreas(typed);

  /** Adds or removes several areas at once */
  function set(areas: Area[], on: boolean) {
    const next = new Set(chosen);
    for (const { id } of areas) if (on) next.add(id); else next.delete(id);
    onChange(next);
  }

  const chip = (area: Area, where?: string) => {
    const on = chosen.has(area.id);
    return (
      <button key={area.id} type="button" aria-pressed={on} className="area-chip" onClick={() => set([area], !on)}>
        {on ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        <span>{name(area.name)}{where && <small> {where}</small>}</span>
      </button>
    );
  };

  return (
    <div className="area-picker">
      <style>{CSS}</style>

      {/* ── Find one place ── */}
      <label className="area-search">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} // must not send the form around it
          aria-label={say("Βρες μια περιοχή", "Find an area")}
          placeholder={say("Βρες περιοχή, π.χ. Ταγαράδες", "Find an area, e.g. Tagarades")}
          autoComplete="off"
        />
      </label>
      {typed.trim().length > 1 && (
        <div className="area-chips" role="group" aria-label={say("Αποτελέσματα", "Results")}>
          {found.map((f) => chip(f.area, f.side ? name(f.side.name) : whereIs(f, locale)))}
          {found.length === 0 && (
            <p role="status" className="area-note">
              {say("Δεν έχουμε ακόμα αυτή την περιοχή στη λίστα.", "We do not have this area in the list yet.")}
            </p>
          )}
        </div>
      )}

      {/* ── A first press for those who have chosen nothing ── */}
      {chosen.size === 0 && home && typed.trim().length < 2 && (
        <button type="button" className="area-offer" onClick={() => { set(areasIn(home.part), true); setPickedTab(home.tab.id); }}>
          <MapPin size={20} aria-hidden="true" />
          <span>
            <strong>{say("Διάλεξε όλη την περιοχή σου", "Choose all of your area")}</strong>
            <small>{name(home.part.name)}</small>
          </span>
          <Plus size={20} aria-hidden="true" />
        </button>
      )}

      {!full && (
        <button type="button" className="area-more" onClick={() => setFull(true)}>
          {say("Δες όλες τις περιοχές", "See all areas")} <ChevronDown size={17} aria-hidden="true" />
        </button>
      )}

      {/* ── Big cities, and the rest ── */}
      {full && <>
      <div className="area-tabs" role="group" aria-label={say("Πόλη", "City")}>
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === tab.id} onClick={() => { setPickedTab(t.id); setOpen(null); }}>
            {t.id === "other" ? say(t.name, "Other cities") : name(t.name)}
          </button>
        ))}
      </div>

      <ul className="area-list">
        {tab.parts.map((part) => {
          const areas  = areasIn(part);
          const count  = areas.filter((a) => chosen.has(a.id)).length;
          const all    = count === areas.length;
          const isOpen = open === part.id;
          const panel  = `${uid}-${part.id}`;
          return (
            <li key={part.id} data-on={count > 0 || undefined}>
              <div className="area-row">
                {/* Some chosen: a press completes it, the next one clears it */}
                <button type="button" role="checkbox" aria-checked={all ? true : count > 0 ? "mixed" : false} className="area-side" onClick={() => set(areas, !all)}>
                  <span className="area-box" aria-hidden="true">{all ? <Check size={17} strokeWidth={3} /> : count > 0 ? <Minus size={17} strokeWidth={3} /> : null}</span>
                  <span className="area-text">
                    <strong>{name(part.name)}</strong>
                    <small>
                      {all && areas.length > 1
                        ? say(`Όλες οι περιοχές (${count})`, `All ${count} areas`)
                        : count > 0 && areas.length > 1
                        ? say(`${count} από ${areas.length} περιοχές`, `${count} of ${areas.length} areas`)
                        : areas.slice(0, 3).map((a) => name(a.name)).join(", ") + (areas.length > 3 ? "…" : "")}
                    </small>
                  </span>
                </button>
                {areas.length > 1 && (
                  <button type="button" className="area-open" aria-expanded={isOpen} aria-controls={panel}
                    aria-label={say(`Περιοχές: ${part.name}`, `Areas: ${name(part.name)}`)} onClick={() => setOpen(isOpen ? null : part.id)}>
                    {say("Περιοχές", "Areas")} <ChevronDown size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              {isOpen && (
                <div id={panel} className="area-inside">
                  {part.municipalities.map((m) => (
                    <div key={m.id} role="group" aria-label={name(m.name)}>
                      {part.municipalities.length > 1 && <p>{name(m.name)}</p>}
                      <div className="area-chips">{m.areas.map((a) => chip(a))}</div>
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </>}
    </div>
  );
}

const CSS = `
.area-picker { display: flex; flex-direction: column; gap: 0.875rem; color: var(--color-text); }
.area-picker button { font: inherit; color: inherit; cursor: pointer; }
.area-picker small { display: block; font-size: 0.8125rem; font-weight: 400; color: var(--color-text-muted); }
.area-search { display: flex; align-items: center; gap: 0.625rem; padding: 0 0.875rem; min-height: 48px; border: 1.5px solid var(--color-border-strong); border-radius: 12px; background: var(--color-bg-elevated); color: var(--color-text-muted); }
.area-search:focus-within { border-color: var(--color-primary); outline: 2px solid var(--color-primary); outline-offset: 1px; }
.area-search input { flex: 1; min-width: 0; border: 0; outline: 0 !important; background: none; font: inherit; font-size: 1rem; color: var(--color-text); }
.area-note { margin: 0; font-size: 0.9rem; color: var(--color-text-muted); }
.area-chips { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.area-picker .area-chip { display: inline-flex; align-items: center; gap: 0.375rem; min-height: 40px; padding: 0.375rem 0.875rem 0.375rem 0.625rem; border: 1.5px solid var(--color-border-strong); border-radius: 99px; background: var(--color-bg-elevated); font-size: 0.9375rem; text-align: left; }
.area-chip > svg { flex-shrink: 0; color: var(--color-text-muted); }
.area-picker .area-chip[aria-pressed="true"] { border-color: var(--color-primary); background: var(--color-primary-bg); color: var(--color-primary-text); font-weight: 600; }
.area-chip[aria-pressed="true"] > svg { color: var(--color-primary-text); }
.area-offer { display: flex; align-items: center; gap: 0.75rem; min-height: 60px; padding: 0.625rem 1rem; border: 1.5px solid var(--color-primary); border-radius: 12px; background: var(--color-primary-bg); text-align: left; }
.area-offer > span { flex: 1; }
.area-offer > svg { flex-shrink: 0; color: var(--color-primary-text); }
.area-picker .area-more { align-self: flex-start; display: inline-flex; align-items: center; gap: 0.25rem; min-height: 44px; padding: 0; border: 0; background: none; font-weight: 600; font-size: 0.9375rem; color: var(--color-primary-text); }
.area-tabs { display: flex; flex-wrap: wrap; gap: 0.375rem; }
.area-picker .area-tabs button { flex: 1 1 auto; min-height: 44px; padding: 0.375rem 0.75rem; border: 1.5px solid var(--color-border); border-radius: 10px; background: var(--color-bg-elevated); font-size: 0.9375rem; font-weight: 600; color: var(--color-text-muted); }
.area-picker .area-tabs button[aria-pressed="true"] { border-color: var(--color-primary-fill); background: var(--color-primary-fill); color: #fff; }
.area-list { list-style: none; margin: 0; padding: 0; border: 1.5px solid var(--color-border); border-radius: 14px; background: var(--color-bg-elevated); overflow: hidden; }
.area-list > li + li { border-top: 1px solid var(--color-border); }
.area-row { display: flex; align-items: stretch; }
.area-side { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.75rem; min-height: 64px; padding: 0.625rem 0.25rem 0.625rem 0.875rem; border: 0; background: none; text-align: left; }
.area-text { min-width: 0; }
.area-text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.area-box { flex-shrink: 0; display: grid; place-items: center; width: 26px; height: 26px; border: 2px solid var(--color-border-strong); border-radius: 7px; color: #fff; }
li[data-on] .area-box { border-color: var(--color-primary-fill); background: var(--color-primary-fill); }
.area-picker .area-open { flex-shrink: 0; display: inline-flex; align-items: center; gap: 0.25rem; padding: 0 0.75rem 0 0.5rem; border: 0; background: none; font-size: 0.875rem; font-weight: 600; color: var(--color-primary-text); }
.area-open svg { transition: transform 0.2s; }
.area-open[aria-expanded="true"] svg { transform: rotate(180deg); }
.area-inside { display: flex; flex-direction: column; gap: 0.875rem; padding: 0.25rem 1rem 1.125rem; }
.area-inside p { margin: 0 0 0.375rem; font-size: 0.8125rem; font-weight: 600; color: var(--color-text-muted); }
.area-picker button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) { .area-open svg { transition: none; } }
`;
