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
import { cookies, headers } from "next/headers";
import { Commissioner } from "next/font/google";
import Script         from "next/script";
import { getThemeColors } from "@/lib/theme-server";
import { THEME_MODE_COOKIE, parseThemeMode, themeCss } from "@/lib/theme";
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

  // Colours chosen in the admin panel, in a light and a dark set, and which
  // of the two this visitor wants. Both arrive with the first paint (no flash).
  const [themeColors, cookieStore] = await Promise.all([getThemeColors(), cookies()]);
  const mode = parseThemeMode(cookieStore.get(THEME_MODE_COOKIE)?.value);

  // Google Analytics — only loads when NEXT_PUBLIC_GA_ID is set.
  // It is not set today. Before setting it: ask visitors for consent, and
  // change the cookies page, which says that we have no statistics cookies.
  // Add G-XXXXXXXXXX to Vercel Environment Variables to activate.
  const gaId = process.env.NEXT_PUBLIC_GA_ID;

  return (
    <html lang={locale} className={commissioner.variable} data-theme={mode} data-scroll-behavior="smooth">
      <head>
        {/* Only hex colours checked by isHexColor and our own text get in here */}
        <style id="theme-colors" dangerouslySetInnerHTML={{ __html: themeCss(themeColors) }} />
      </head>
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
