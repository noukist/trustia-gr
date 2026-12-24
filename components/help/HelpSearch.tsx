// =============================================================
// components/help/HelpSearch.tsx
// =============================================================
// The search box of /help. While it is empty the page shows all the
// articles (children); with a question, only the ones that answer it.
// The search itself runs here in the browser, lib/help/search.ts.
// =============================================================

"use client";

import { useDeferredValue, useState } from "react";
import { Search } from "lucide-react";
import Input from "@/components/ui/Input";
import ArticleList, { type ArticleItem } from "@/components/help/ArticleList";
import { searchHelp } from "@/lib/help/search";
import { useLocale } from "next-intl";
import { useSay } from "@/lib/say";

export default function HelpSearch({ articles, children }: { articles: ArticleItem[]; children: React.ReactNode }) {
  const say = useSay();
  const locale = useLocale();
  const [text, setText] = useState("");
  const question = useDeferredValue(text).trim();
  const asking = question.length > 2;
  const found = asking ? searchHelp(question, locale).flatMap((hit) => articles.find((a) => a.slug === hit.slug) ?? []) : [];

  return (
    <>
      <Input
        id="help-search" type="search" icon={Search} value={text} onChange={(e) => setText(e.target.value)} maxLength={200}
        label={say("Τι ψάχνεις;", "What are you looking for?")}
        placeholder={say("π.χ. αλλαγή ώρας ραντεβού", "e.g. change my appointment")}
      />
      {/* Said aloud by screen readers when it changes */}
      <p role="status" style={{ margin: "0.75rem 0 0", fontSize: "0.9rem", color: "var(--color-text-muted)" }}>
        {!asking ? "" : found.length
          ? say(found.length === 1 ? "Αυτό μάλλον απαντάει:" : "Αυτά μάλλον απαντούν:", found.length === 1 ? "This probably answers it:" : "These probably answer it:")
          : say("Δεν βρήκαμε κάτι γι' αυτό. Δοκίμασε με άλλα λόγια ή γράψε μας, πιο κάτω.", "We found nothing on this. Try other words, or write to us below.")}
      </p>
      {asking ? <div style={{ marginTop: "0.75rem" }}>{found.length > 0 && <ArticleList articles={found} />}</div> : children}
    </>
  );
}
