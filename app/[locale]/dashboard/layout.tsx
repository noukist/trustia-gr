// app/[locale]/dashboard/layout.tsx: gives the editors of the dashboard all
// texts. The layout of the site leaves the large "dashboard" group out, so
// that visitors do not download it (SERVER_ONLY_TEXTS in app/[locale]/layout.tsx).
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";

export default async function DashboardLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <NextIntlClientProvider locale={locale} messages={await getMessages()}>{children}</NextIntlClientProvider>;
}
