// =============================================================
// components/services/UntilHelp.tsx
// =============================================================
// One line above the results that opens to three steps for the first
// minutes (lib/until-help.ts). Closed at first: most visitors are in no
// hurry. A plain <details>, so it opens even before the scripts load.
// =============================================================

import { useLocale } from "next-intl";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { UNTIL_HELP } from "@/lib/until-help";

export default function UntilHelp({ categoryId }: { categoryId: string }) {
  const lang  = useLocale() === "en" ? 1 : 0;
  // hasOwn: the id comes from the address of the page
  const steps = Object.hasOwn(UNTIL_HELP, categoryId) ? UNTIL_HELP[categoryId] : null;
  if (!steps) return null;

  const sources = [...new Map(steps.flatMap((s) => s.sources).map((s) => [s.url, s])).values()];
  const call: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 1rem", borderRadius: "10px", fontWeight: 700,
    textDecoration: "none", backgroundColor: "var(--color-danger-fill, #C93A2B)", color: "#fff",
  };

  return (
    <details
      className="until-help"
      style={{ backgroundColor: "var(--color-warning-bg, #FEF3D3)", border: "1.5px solid var(--color-warning-border, #F5CF6B)", borderRadius: "14px", color: "var(--color-text)" }}
    >
      <style>{`
        .until-help summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 0.625rem; min-height: 48px; padding: 0.5rem 1.125rem; font-weight: 700; }
        .until-help summary::-webkit-details-marker { display: none; }
        .until-help summary svg:last-child { margin-left: auto; flex-shrink: 0; }
        .until-help[open] summary svg:last-child { transform: rotate(180deg); }
      `}</style>
      <summary>
        <TriangleAlert size={20} aria-hidden style={{ flexShrink: 0, color: "var(--color-warning-text, #8A4B0B)" }} />
        {["Επείγον; Τι κάνεις μέχρι να έρθει", "Urgent? What to do until help arrives"][lang]}
        <ChevronDown size={18} aria-hidden />
      </summary>
      <div style={{ padding: "0.25rem 1.125rem 1.125rem", fontSize: "0.9375rem", lineHeight: 1.55 }}>
        <ol style={{ margin: 0, paddingLeft: "1.375rem", listStyle: "decimal", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {steps.map((s) => (
            <li key={s.title[0]}><strong>{s.title[lang]}</strong><br />{s.text[lang]}</li>
          ))}
        </ol>
        <p style={{ margin: "1rem 0 0", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.625rem" }}>
          <span style={{ flexBasis: "100%" }}>{["Κινδυνεύει κάποιος;", "Is somebody in danger?"][lang]}</span>
          <a href="tel:112" style={call}>{["Κλήση 112", "Call 112"][lang]}</a>
          <a href="tel:199" style={call}>{["Κλήση 199", "Call 199"][lang]}</a>
        </p>
        <p style={{ margin: "0.875rem 0 0", fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
          {["Γενικές οδηγίες. Πηγές: ", "General advice. Sources: "][lang]}
          {sources.map((s, i) => (
            <span key={s.url}>{i > 0 && ", "}<a href={s.url} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>{s.name}</a></span>
          ))}
        </p>
      </div>
    </details>
  );
}
