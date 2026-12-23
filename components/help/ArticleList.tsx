// =============================================================
// components/help/ArticleList.tsx: help articles as a list of links
// =============================================================

import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

/** One article in one language, ready to show */
export interface ArticleItem { slug: string; title: string; short: string }

export default function ArticleList({ articles }: { articles: ArticleItem[] }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.625rem" }}>
      {articles.map((a) => (
        <li key={a.slug}>
          <Link
            href={`/help/${a.slug}`} className="hover-outline"
            style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.875rem 1rem", border: "1.5px solid var(--color-border)", borderRadius: "12px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", textDecoration: "none" }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: "1rem", lineHeight: 1.35 }}>{a.title}</strong>
              <span style={{ display: "block", marginTop: "0.25rem", fontSize: "0.875rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>{a.short}</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" style={{ flexShrink: 0, color: "var(--color-primary-text, var(--color-primary))" }} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
