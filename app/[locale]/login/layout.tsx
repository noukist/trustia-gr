// app/[locale]/login/layout.tsx: title and description for search engines.
// The page itself runs in the browser ("use client") and cannot export them.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return pageMetadata({
    locale, path: "/login",
    title:       en ? "Log in" : "Σύνδεση",
    description: en
      ? "Log in to Trustia for bookings, favourites and reviews."
      : "Σύνδεση στο Trustia για κρατήσεις, αγαπημένους και κριτικές.",
    index: false, // nothing here for somebody who searches
  });
}

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
