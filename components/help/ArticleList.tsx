// =============================================================
// components/help/ArticleList.tsx: help articles as a list of links
// =============================================================

import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

/** One article in one language, ready to show */
export interface ArticleItem { slug: string; title: string; short: string }

export default function ArticleList({ articles }: { articles: ArticleItem[] }) {
  return (
    <ul className="sheet rows">
      {articles.map((a) => (
        <li key={a.slug}>
          <Link href={`/help/${a.slug}`}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: "block", lineHeight: 1.35 }}>{a.title}</strong>
              <span style={{ display: "block", marginTop: "0.25rem", fontSize: "var(--type-1)", lineHeight: 1.5, color: "var(--color-text-muted)" }}>{a.short}</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
