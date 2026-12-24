// app/[locale]/register/professional/layout.tsx: title and description for search engines.
// The page itself runs in the browser ("use client") and cannot export them.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  const title = en ? "Professional sign-up: 6 months free" : "Εγγραφή επαγγελματία: 6 μήνες δωρεάν";
  const page = pageMetadata({
    locale, path: "/register/professional", title,
    description: en
      ? "Create your profile in a few minutes. No card needed, no commission."
      : "Φτιάξε το προφίλ σου σε λίγα λεπτά. Δεν χρειάζεται κάρτα, δεν υπάρχει προμήθεια.",
  });
  // The layout of /register stands between this one and the template that adds the name of the site
  return { ...page, title: { absolute: `${title} | Trustia.gr` } };
}

export default function RegisterProfessionalLayout({ children }: { children: ReactNode }) {
  return children;
}
