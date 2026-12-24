// =============================================================
// components/ui/Pager.tsx
// =============================================================
// Previous / next links under a long list. Server Component: the page
// number lives in the URL, so it works without JavaScript and every
// page can be shared. Renders nothing when everything fits on one page.
// =============================================================

import type { CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

/** The page asked for in the URL, kept inside 1..pages */
export function currentPage(raw: string, pages: number): number {
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), Math.max(pages, 1)) : 1;
}

const LINK: CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: "0.25rem", minHeight: "44px", padding: "0 1rem",
  border: "1.5px solid var(--color-primary)", borderRadius: "10px", backgroundColor: "var(--color-bg-elevated)",
  color: "var(--color-primary-text)", fontSize: "0.9375rem", fontWeight: 600, textDecoration: "none",
};

export default function Pager({ page, pages, href, labels }: {
  page:   number;
  pages:  number;
  /** Path of a page, without the language prefix */
  href:   (page: number) => string;
  labels: { previous: string; next: string; status: string; nav: string };
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={labels.nav} style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "0.75rem", marginTop: "2rem" }}>
      {page > 1 && <Link rel="prev" href={href(page - 1)} style={LINK}><ChevronLeft size={18} aria-hidden="true" />{labels.previous}</Link>}
      <span style={{ fontSize: "0.9375rem", color: "var(--color-text-muted)" }}>{labels.status}</span>
      {page < pages && <Link rel="next" href={href(page + 1)} style={LINK}>{labels.next}<ChevronRight size={18} aria-hidden="true" /></Link>}
    </nav>
  );
}
