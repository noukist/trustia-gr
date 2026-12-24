// =============================================================
// components/admin/AppearanceTab.tsx
// =============================================================
// Admin tab: the site's colours, and its graphics (GraphicsPanel).
//
//   1. Pick a ready palette, or set the three colours by hand
//   2. See the real pages recoloured on the right, live
//   3. Save: visitors get the new colours on their next page
//
// Nothing changes for visitors before "Αποθήκευση". The preview is
// the actual site in an iframe; we only set CSS variables inside it.
// =============================================================

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Smartphone } from "lucide-react";
import Button from "@/components/ui/Button";
import { saveTheme } from "@/app/actions/save-theme";
import GraphicsPanel from "@/components/admin/GraphicsPanel";
import { PALETTE_EVENT } from "@/lib/three/palette";
import type { GraphicsSettings, Season } from "@/lib/graphics";
import {
  THEME_PRESETS, buildTheme, findPreset, isHexColor, themeCss,
  type ThemeColors,
} from "@/lib/theme";

const FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: "primary", label: "Κύριο",   hint: "Κουμπιά, σύνδεσμοι, τίτλοι" },
  { key: "accent",  label: "Τονισμός", hint: "Ετικέτες, αστέρια, λεπτομέρειες" },
  { key: "deep",    label: "Σκούρο",  hint: "Φόντο αρχικής και κάτω μέρος του site" },
];

/** The homepage at the house, dressed for a season that may not be saved yet */
const housePath = (season: GraphicsSettings["season"]) => `/?season=${season}#house`;

export default function AppearanceTab({ saved: initial, graphics, today, sampleSlug }: {
  saved: ThemeColors;
  graphics: GraphicsSettings;
  /** The season the calendar gives today */
  today: Season;
  /** A professional whose profile is shown in the preview, if there is one */
  sampleSlug?: string;
}) {
  const [saved,  setSaved]  = useState(initial);
  const [colors, setColors] = useState(initial);
  // What is typed in the text boxes; may be half-written, so it is kept apart from `colors`
  const [typed,  setTyped]  = useState(initial);
  const [phone,  setPhone]  = useState(false);
  const [dark,   setDark]   = useState(false); // preview only: visitors choose for themselves
  const [page,   setPage]   = useState("/");
  const [season, setSeason] = useState(graphics.season);
  const [busy,   setBusy]   = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const frame  = useRef<HTMLIFrameElement>(null);
  const redraw = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { vars, adjusted } = buildTheme(colors);
  const preset  = findPreset(colors);
  const changed = FIELDS.some(({ key }) => colors[key].toUpperCase() !== saved[key].toUpperCase());

  // ── Preview: same-origin iframe, so its variables can be set from here
  const paint = useCallback(() => {
    const root = frame.current?.contentDocument?.documentElement;
    if (!root) return;
    // The page's own style sheet, written again with the colours on trial
    const sheet = root.ownerDocument.getElementById("theme-colors");
    if (sheet) sheet.textContent = themeCss(colors);
    root.dataset.theme = dark ? "dark" : "light";
    // The 3D drawings follow, once the colour picker rests for a moment
    clearTimeout(redraw.current);
    redraw.current = setTimeout(() => frame.current?.contentWindow?.dispatchEvent(new Event(PALETTE_EVENT)), 250);
  }, [colors, dark]);
  useEffect(paint, [paint]);
  useEffect(() => () => clearTimeout(redraw.current), []);

  const pages = [
    { path: "/", label: "Αρχική" },
    { path: housePath(season), label: "Σπίτι" },
    { path: "/services?category=plumber", label: "Αποτελέσματα" },
    ...(sampleSlug ? [{ path: `/professional/${sampleSlug}`, label: "Προφίλ" }] : []),
  ];

  function choose(next: ThemeColors) {
    setColors(next);
    setTyped(next);
    setStatus(null);
  }

  function edit(key: keyof ThemeColors, value: string) {
    setTyped((t) => ({ ...t, [key]: value }));
    if (isHexColor(value)) setColors((c) => ({ ...c, [key]: value.toUpperCase() }));
    setStatus(null);
  }

  async function save() {
    setBusy(true);
    const result = await saveTheme(colors).catch(() => ({ ok: false, message: undefined }));
    setBusy(false);
    if (result.ok) setSaved(colors);
    setStatus({
      ok:   result.ok,
      text: result.ok ? "Αποθηκεύτηκε. Το site έχει τα νέα χρώματα." : result.message ?? "Δεν αποθηκεύτηκε. Δοκίμασε ξανά.",
    });
  }

  return (
    <div>
      <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.25rem" }}>
        Εμφάνιση
      </h2>
      <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: "0 0 1.5rem" }}>
        Τρία χρώματα αλλάζουν όλο το site. Οι επισκέπτες τα βλέπουν μόνο αφού αποθηκεύσεις.
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* ── Left: choices ── */}
        <div>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: "0 0 0.75rem" }}>Έτοιμες παλέτες</h3>
          <div className="grid grid-cols-2 gap-2">
            {THEME_PRESETS.map((p) => {
              const active = p.id === preset?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(p.colors)}
                  style={{
                    padding:         "0.5rem",
                    border:          active ? "2px solid var(--color-text)" : "2px solid var(--color-border)",
                    borderRadius:    "10px",
                    backgroundColor: "var(--color-bg-elevated)",
                    cursor:          "pointer",
                    textAlign:       "left",
                    fontFamily:      "inherit",
                    fontSize:        "0.8125rem",
                    fontWeight:      600,
                    color:           "var(--color-text)",
                  }}
                >
                  {/* Swatch: proportions follow how much of each colour the site shows */}
                  <span aria-hidden="true" style={{ display: "flex", height: "34px", borderRadius: "6px", overflow: "hidden", marginBottom: "0.375rem" }}>
                    <span style={{ flex: 3, backgroundColor: p.colors.primary }} />
                    <span style={{ flex: 2, backgroundColor: p.colors.deep }} />
                    <span style={{ flex: 1, backgroundColor: p.colors.accent }} />
                  </span>
                  {p.nameEl}
                </button>
              );
            })}
          </div>

          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: "1.5rem 0 0.75rem" }}>Δικά σου χρώματα</h3>
          {FIELDS.map(({ key, label, hint }) => (
            <div key={key} style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.75rem" }}>
              <input
                type="color"
                value={colors[key].toLowerCase()}
                onChange={(e) => edit(key, e.target.value.toUpperCase())}
                aria-label={`${label}: επιλογή χρώματος`}
                style={{ width: "48px", height: "44px", padding: "2px", border: "1.5px solid var(--color-border)", borderRadius: "8px", backgroundColor: "var(--color-bg-elevated)", cursor: "pointer", flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontWeight: 600, fontSize: "0.875rem" }}>{label}</p>
                <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--color-text-muted)" }}>{hint}</p>
              </div>
              <input
                type="text"
                value={typed[key]}
                onChange={(e) => edit(key, e.target.value.trim())}
                onBlur={() => setTyped(colors)} // a half-typed code goes back to the last valid one
                maxLength={7}
                spellCheck={false}
                aria-label={`${label}: κωδικός χρώματος`}
                className="ui-field-input"
                style={{ width: "102px", flexShrink: 0 }}
              />
            </div>
          ))}

          {adjusted.length > 0 && (
            <p style={{ fontSize: "0.8125rem", lineHeight: 1.5, padding: "0.75rem", borderRadius: "8px", backgroundColor: "var(--color-bg-light)", border: "1px solid var(--color-border)", margin: "0 0 0.75rem" }}>
              {adjusted.map((k) => (
                <span key={k} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span aria-hidden="true" style={{ width: "16px", height: "16px", borderRadius: "4px", backgroundColor: vars[k === "primary" ? "--color-primary" : "--color-deep"], flexShrink: 0 }} />
                  {FIELDS.find((f) => f.key === k)!.label}: θα μπει λίγο πιο σκούρο, για να διαβάζονται τα άσπρα γράμματα.
                </span>
              ))}
            </p>
          )}

          <div style={{ display: "flex", gap: "0.625rem", flexWrap: "wrap", marginTop: "1.25rem" }}>
            <Button onClick={save} loading={busy} disabled={!changed}>Αποθήκευση</Button>
            <Button variant="outline" onClick={() => choose(saved)} disabled={!changed || busy}>Αναίρεση</Button>
          </div>
          {status && (
            <p role="status" style={{ display: "flex", gap: "0.375rem", alignItems: "center", fontSize: "0.875rem", fontWeight: 600, margin: "0.75rem 0 0", color: status.ok ? "var(--color-text)" : "var(--color-danger)" }}>
              {status.ok && <Check size={16} aria-hidden="true" />}
              {status.text}
            </p>
          )}

          <GraphicsPanel
            saved={graphics}
            today={today}
            onSeason={(next) => { setSeason(next); setPage(housePath(next)); }}
          />
        </div>

        {/* ── Right: the real pages ── */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: 0 }}>Προεπισκόπηση</h3>
            <div role="group" aria-label="Σελίδα προεπισκόπησης" style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem", marginRight: "auto" }}>
              {pages.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  aria-pressed={page === p.path}
                  onClick={() => setPage(p.path)}
                  style={{ padding: "0.625rem 0.75rem", border: "none", borderRadius: "8px", cursor: "pointer", fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: 600, backgroundColor: page === p.path ? "var(--color-border)" : "transparent", color: "var(--color-text)" }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={dark}
              onClick={() => setDark(!dark)}
              style={{ display: "flex", alignItems: "center", gap: "0.375rem", padding: "0.625rem 0.75rem", border: "none", borderRadius: "8px", cursor: "pointer", fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: 600, backgroundColor: dark ? "var(--color-border)" : "transparent", color: "var(--color-text)" }}
            >
              <Moon size={16} aria-hidden="true" /> Σκούρο θέμα
            </button>
            <div role="group" aria-label="Μέγεθος προεπισκόπησης" style={{ display: "flex", gap: "0.25rem" }}>
              {[{ on: false, label: "Υπολογιστής", Icon: Monitor }, { on: true, label: "Κινητό", Icon: Smartphone }].map(({ on, label, Icon }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={phone === on}
                  aria-label={label}
                  onClick={() => setPhone(on)}
                  style={{ display: "flex", padding: "0.625rem", border: "none", borderRadius: "8px", cursor: "pointer", backgroundColor: phone === on ? "var(--color-border)" : "transparent", color: "var(--color-text)" }}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </div>
          <iframe
            ref={frame}
            src={page}
            title="Προεπισκόπηση του site"
            onLoad={paint}
            style={{ display: "block", width: phone ? "390px" : "100%", maxWidth: "100%", height: "680px", margin: "0 auto", border: "1.5px solid var(--color-border)", borderRadius: "12px", backgroundColor: "var(--color-bg)" }}
          />
        </div>
      </div>
    </div>
  );
}
