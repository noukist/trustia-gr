// =============================================================
// app/layout.tsx — Thin root layout
// =============================================================
// This is the outermost layout — it handles <html> and <body>.
// All locale-specific concerns (Navbar, Footer, translations)
// are handled by app/[locale]/layout.tsx.
//
// The lang attribute is read from the x-next-intl-locale header
// that our proxy.ts sets on every request, so it correctly reflects
// the user's active locale (el or en).
// =============================================================

import React          from "react";
import { headers }    from "next/headers";
import { Commissioner } from "next/font/google";
import Script         from "next/script";
import { getThemeColors } from "@/lib/theme-server";
import { buildTheme }     from "@/lib/theme";
import "./globals.css";

// Commissioner has real Greek letters. DM Sans has none ("latin-ext" does not
// include Greek), so every Greek word fell back to whatever the device had.
// It is a variable font: all weights come in one file per alphabet.
const commissioner = Commissioner({
  subsets:  ["greek", "latin"],
  display:  "swap",
  variable: "--font-commissioner",
});

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read the locale that next-intl detected for this request.
  // The proxy.ts middleware sets this header via createIntlMiddleware.
  const headersList = await headers();
  const locale = headersList.get("x-next-intl-locale") ?? "el";

  // Colours chosen in the admin panel. Set on <html>, so they win over the
  // defaults of globals.css and arrive with the first paint (no flash).
  const themeColors = await getThemeColors();

  // Google Analytics — only loads when NEXT_PUBLIC_GA_ID is set.
  // Add G-XXXXXXXXXX to Vercel Environment Variables to activate.
  const gaId = process.env.NEXT_PUBLIC_GA_ID;

  return (
    <html lang={locale} className={commissioner.variable} style={themeColors ? (buildTheme(themeColors).vars as React.CSSProperties) : undefined} data-scroll-behavior="smooth">
      <body className={`${commissioner.className} antialiased`}>
        {children}

        {/* ── Google Analytics 4 ── */}
        {gaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
              strategy="afterInteractive"
            />
            <Script id="ga-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${gaId}',{page_path:window.location.pathname});`}
            </Script>
          </>
        )}
      </body>
    </html>
  );
}
