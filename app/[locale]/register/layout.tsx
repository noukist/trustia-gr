// app/[locale]/register/layout.tsx: title and description for search engines.
// The page itself runs in the browser ("use client") and cannot export them.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return pageMetadata({
    locale, path: "/register",
    title:       en ? "Free customer sign-up" : "Δωρεάν εγγραφή πελάτη",
    description: en
      ? "Create a free account to see phone numbers, book appointments and write reviews."
      : "Φτιάξε δωρεάν λογαριασμό για να βλέπεις τηλέφωνα, να κλείνεις ραντεβού και να γράφεις κριτικές.",
  });
}

export default function RegisterLayout({ children }: { children: ReactNode }) {
  return children;
}
