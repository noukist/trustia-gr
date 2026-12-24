// =============================================================
// components/layout/FooterByPage.tsx
// =============================================================
// Which footer a page gets.
//
// The full footer (logo, four columns of links, social icons) is about two
// phone screens tall. Under a page where somebody is working (signing in,
// registering, the dashboard, the admin panel) it only makes the page look
// longer than it is and offers ways out in the middle of a task. Those pages
// get one line: the year, terms, privacy, help.
//
// The full footer is built on the server (components/layout/Footer.tsx) and
// arrives here ready as `full`; this component only chooses, because only
// the browser side knows the path without making every page dynamic.
// =============================================================

"use client";

import type { ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { isWorkingPage } from "@/lib/working-pages";

export default function FooterByPage({ full }: { full: ReactNode }) {
  const say      = useSay();
  const pathname = usePathname(); // without the /en prefix

  if (!isWorkingPage(pathname)) return <>{full}</>;

  const links = [
    { href: "/terms",   label: say("Όροι Χρήσης", "Terms") },
    { href: "/privacy", label: say("Απόρρητο", "Privacy") },
    { href: "/help",    label: say("Βοήθεια", "Help") },
  ];

  // The dashboard has fixed tabs at the bottom of a phone: the line stays above them
  return (
    <footer className={pathname.startsWith("/dashboard") ? "short-footer above-tabs" : "short-footer"}>
      <span>&copy; {new Date().getFullYear()} Trustia.gr</span>
      {links.map(({ href, label }) => (
        <Link key={href} href={href}>{label}</Link>
      ))}
    </footer>
  );
}
