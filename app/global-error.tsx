// =============================================================
// app/global-error.tsx
// =============================================================
// The last safety net: shown when the frame around every page (menu,
// footer, colours) fails. app/[locale]/error.tsx covers the page inside it.
//
// It replaces the whole document, so nothing of the site can be used here:
// no translations, no colours from the admin panel, no menu. Colours are
// the ones in globals.css, with the visitor's choice of light or dark.
// =============================================================

"use client"; // error boundaries must be client components

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_COLORS, THEME_MODE_COOKIE, parseThemeMode, themeCss } from "@/lib/theme";
import "./globals.css";

const never = () => () => {}; // address and cookie do not change while this is shown

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const en   = useSyncExternalStore(never, () => /^\/en(\/|$)/.test(window.location.pathname), () => false);
  const mode = useSyncExternalStore(never, () => parseThemeMode(document.cookie.match(new RegExp(`(?:^|;\\s*)${THEME_MODE_COOKIE}=([^;]*)`))?.[1]), () => parseThemeMode(undefined));
  useEffect(() => { console.error(error); }, [error]);

  const button = { minHeight: "48px", padding: "0 1.5rem", borderRadius: "10px", fontSize: "1rem", fontWeight: 600, fontFamily: "inherit", cursor: "pointer", display: "inline-flex", alignItems: "center", textDecoration: "none" } as const;
  return (
    <html lang={en ? "en" : "el"} data-theme={mode}>
      <head>
        <title>{en ? "Something went wrong | Trustia.gr" : "Κάτι δεν πήγε καλά | Trustia.gr"}</title>
        <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_COLORS) }} />
      </head>
      <body style={{ fontFamily: "Commissioner, system-ui, sans-serif", backgroundColor: "var(--color-bg)", color: "var(--color-text)" }}>
        <main role="alert" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0.75rem", padding: "3rem 1.5rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "clamp(1.375rem, 4vw, 2rem)", fontWeight: 800, margin: 0 }}>
            {en ? "Something went wrong" : "Κάτι δεν πήγε καλά"}
          </h1>
          <p style={{ color: "var(--color-text-muted)", margin: "0 0 0.75rem", maxWidth: "400px", lineHeight: 1.6 }}>
            {en ? "Check your connection and try again." : "Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem", justifyContent: "center" }}>
            <button type="button" onClick={() => retry()} style={{ ...button, border: "none", backgroundColor: "var(--color-primary)", color: "var(--color-on-primary, white)" }}>
              {en ? "Try again" : "Δοκίμασε ξανά"}
            </button>
            {/* A full load on purpose: the running site is what failed */}
            <a href={en ? "/en" : "/"} style={{ ...button, border: "1.5px solid var(--color-primary)", color: "var(--color-primary-text)" }}>
              {en ? "Home page" : "Αρχική σελίδα"}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
