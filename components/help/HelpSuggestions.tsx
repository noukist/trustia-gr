// =============================================================
// components/help/HelpSuggestions.tsx
// =============================================================
// Under the contact form: up to two articles that may already answer what
// somebody is writing. They open in a new tab, so that the message stays.
// =============================================================

"use client";

import { useDeferredValue } from "react";
import { articleBySlug, inLocale } from "@/lib/help/articles";
import { searchHelp } from "@/lib/help/search";
import { Link } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { useSay } from "@/lib/say";

export default function HelpSuggestions({ text }: { text: string }) {
  const say = useSay();
  const locale = useLocale();
  const question = useDeferredValue(text).trim();
  const hits = question.length < 10 ? [] : searchHelp(question, locale, 2);
  if (!hits.length) return null;

  return (
    <div role="status" style={{ padding: "0.875rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)", color: "var(--color-text)", fontSize: "0.9rem", lineHeight: 1.5 }}>
      <strong>{say("Μήπως σε βοηθάει αυτό;", "Does this help?")}</strong>
      <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.25rem", listStyle: "disc" }}>
        {hits.map(({ slug }) => (
          <li key={slug}>
            <Link href={`/help/${slug}`} target="_blank" style={{ color: "var(--color-primary-text, var(--color-primary-dark))", fontWeight: 600 }}>{inLocale(articleBySlug(slug)!.title, locale)}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
