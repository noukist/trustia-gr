// =============================================================
// components/dashboard/AreasEditor.tsx
// =============================================================
// Dashboard editor for the areas a professional serves.
//
// DATA MODEL
//   professional_areas (professional_id, area_id) — junction table.
//   RLS: pro_areas_manage_own allows the professional to INSERT/DELETE
//   their own rows.
//
// UX
//   The choice itself is components/areas/AreaPicker.tsx, the same as in
//   the registration. Here: load, a bar that says what is chosen, save.
//   Save adds the new rows, then removes the ones no longer chosen.
//
// WHAT IT CHANGES
//   The search, the map and the landing pages, see lib/areas.ts.
// =============================================================

"use client";

import { useLocale } from "next-intl";
import { useSay } from "@/lib/say";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { createClient }  from "@/lib/supabase/client";
import AreaPicker from "@/components/areas/AreaPicker";
import { useAddedAreas } from "@/components/areas/useAddedAreas";
import { describeChoice } from "@/lib/area-choice";
import { ArrowDown, Check, Loader2, AlertCircle, MapPin } from "lucide-react";

export default function AreasEditor({
  professionalId,
  base,
}: {
  professionalId: string;
  /** Where the professional is based: that side is offered first */
  base?: React.ComponentProps<typeof AreaPicker>["base"];
}) {
  const say = useSay();
  const locale = useLocale();
  const added  = useAddedAreas();
  // Set of area IDs currently selected
  const [selected, setSelected]   = useState<Set<string>>(new Set());
  const [loading,  setLoading]    = useState(true);
  const [saving,   setSaving]     = useState(false);
  const [status,   setStatus]     = useState<"idle" | "success" | "error">("idle");
  const [loadFailed, setLoadFailed] = useState(false);

  // ── Load existing areas ──────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("professional_areas")
      .select("area_id")
      .eq("professional_id", professionalId);

    // Saving over a list we could not read would delete it
    setLoadFailed(Boolean(error));
    setSelected(new Set((data ?? []).map((r) => r.area_id as string)));
    setLoading(false);
  }, [professionalId]);

  useEffect(() => { load(); }, [load]);

  // ── Is there more of the list under the bar? ─────────────────
  // The bar at the bottom covers the list, so it must say that it goes on
  const end = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (loading || !end.current) return;
    // The bar and the menu under it take about 150 points of a phone
    const watch = new IntersectionObserver(([e]) => setMore(!e.isIntersecting && e.boundingClientRect.top > 0), { rootMargin: "0px 0px -150px 0px" });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [loading, loadFailed]);

  // ── Save ─────────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true);
    setStatus("idle");

    const supabase = createClient();

    // First add, then remove: if something fails half way, the professional
    // has an area too many, never none
    const rows = [...selected].map((areaId) => ({ professional_id: professionalId, area_id: areaId }));
    const { error: addError } = rows.length === 0 ? { error: null } : await supabase
      .from("professional_areas")
      .upsert(rows, { onConflict: "professional_id,area_id", ignoreDuplicates: true });

    let removal = supabase.from("professional_areas").delete().eq("professional_id", professionalId);
    if (rows.length > 0) removal = removal.not("area_id", "in", `(${[...selected].join(",")})`);
    const { error } = addError ? { error: addError } : await removal;

    if (error) {
      console.error("[AreasEditor] save:", error.message);
      setStatus("error");
      setSaving(false);
      return;
    }

    setStatus("success");
    setSaving(false);
    setTimeout(() => setStatus("idle"), 3500);
  }

  // ── Loading skeleton ─────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem", color: "var(--color-text-muted)" }}>
        <Loader2 size={24} style={{ animation: "spin 1s linear infinite", color: "var(--color-primary-text)" }} />
        <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <p role="alert" style={{ color: "var(--color-danger-text)", fontSize: "0.9375rem" }}>
        {say("Δεν μπορέσαμε να φορτώσουμε τις περιοχές σου.", "We could not load your areas.")}{" "}
        <button type="button" onClick={load} style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 700, color: "var(--color-primary-text)", cursor: "pointer" }}>
          {say("Δοκίμασε ξανά", "Try again")}
        </button>
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* ── Intro ── */}
      <div
        style={{
          backgroundColor: "var(--color-primary-bg)",
          border:          "1.5px solid var(--color-primary)",
          borderRadius:    "12px",
          padding:         "0.875rem 1rem",
          display:         "flex",
          gap:             "0.625rem",
          alignItems:      "flex-start",
        }}
      >
        <MapPin size={16} style={{ color: "var(--color-primary-text)", flexShrink: 0, marginTop: "2px" }} />
        <p style={{ fontSize: "0.8375rem", color: "var(--color-primary-text)", margin: 0, lineHeight: 1.5 }}>
          {say("Επίλεξε τις περιοχές που εξυπηρετείς. Εμφανίζεσαι εκεί, ακόμα κι αν η έδρα σου είναι μακριά. Λίγο πιο έξω σε δείχνουμε μόνο όταν δεν υπάρχουν αρκετοί άλλοι, και γράφουμε στον πελάτη πόσο μακριά είναι. Αν δεν επιλέξεις καμία, εμφανίζεσαι έως 60 χλμ. από την έδρα σου.", "Choose the areas you serve. You appear there even if you are based far away. A little further out we show you only when there are not enough others, and we tell the customer how far it is. If you choose none, you appear up to 60 km from your base.")}
        </p>
      </div>

      <AreaPicker chosen={selected} onChange={(next) => { setSelected(next); setStatus("idle"); }} base={base} />
      <div ref={end} aria-hidden="true" style={{ height: "1px", marginTop: "-1.25rem" }} />

      {/* ── Status banners ── */}
      {status === "success" && (
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.75rem 1rem", backgroundColor: "var(--color-success-bg)", border: "1.5px solid var(--color-success-border)", borderRadius: "10px", color: "var(--color-success-text)", fontSize: "0.875rem", fontWeight: 600 }}>
          <Check size={16} /> {say("Αποθηκεύτηκε επιτυχώς!", "Saved!")}
        </div>
      )}
      {status === "error" && (
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.75rem 1rem", backgroundColor: "var(--color-danger-bg)", border: "1.5px solid var(--color-danger-border)", borderRadius: "10px", color: "var(--color-danger-text)", fontSize: "0.875rem" }}>
          <AlertCircle size={16} /> {say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
        </div>
      )}

      {/* ── What is chosen, and save: always in sight, the list is long ── */}
      <div className="areas-save" style={{ position: "sticky", zIndex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.625rem 1rem", padding: "0.75rem 0", borderTop: "1px solid var(--color-border)", backgroundColor: "var(--color-bg-light)" }}>
        {more && (
          <button type="button" className="areas-more" onClick={() => window.scrollBy({ top: window.innerHeight * 0.55, behavior: "smooth" })}>
            {say("Κι άλλες περιοχές", "More areas")} <ArrowDown size={15} aria-hidden="true" />
          </button>
        )}
        <p aria-live="polite" style={{ flex: "1 1 14rem", margin: 0, fontSize: "0.875rem", lineHeight: 1.45, color: "var(--color-text-muted)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {selected.size > 0 ? describeChoice(selected, locale, added) : say("Καμία επιλογή: έως 60 χλμ. από την έδρα σου", "Nothing chosen: up to 60 km from your base")}
        </p>
      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        style={{
          display:         "inline-flex",
          alignItems:      "center",
          justifyContent:  "center",
          gap:             "0.5rem",
          flex:            "1 1 auto", // may wrap to two lines with large letters on a small phone
          minHeight:       "48px",
          padding:         "0.75rem 1.5rem",
          backgroundColor: "var(--color-primary-fill)",
          color:           "#fff",
          border:          "none",
          borderRadius:    "10px",
          fontWeight:      700,
          fontSize:        "0.9375rem",
          fontFamily:      "inherit",
          cursor:          saving ? "not-allowed" : "pointer",
          opacity:         saving ? 0.7 : 1,
        }}
      >
        {saving
          ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
          : <Check size={16} />
        }
        {saving ? say("Αποθήκευση…", "Saving…") : say("Αποθήκευση Περιοχών", "Save areas")}
      </button>
      </div>

      <style>{`
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        .areas-save { bottom: 0; }
        /* The list fades out under the bar instead of being cut in half */
        .areas-save:has(.areas-more)::before { content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: 56px; pointer-events: none; background: linear-gradient(to bottom, transparent, var(--color-bg-light)); }
        .areas-more { position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); display: inline-flex; align-items: center; gap: 0.375rem; min-height: 36px; padding: 0 0.875rem; border: 1px solid var(--color-border-strong); border-radius: 99px; background: var(--color-bg-elevated); box-shadow: var(--shadow-lg); font: inherit; font-size: 0.875rem; font-weight: 600; white-space: nowrap; color: var(--color-primary-text); cursor: pointer; }
        @media (max-width: 768px) { .areas-save { bottom: 58px; } } /* above the bar at the bottom */
      `}</style>
    </div>
  );
}
