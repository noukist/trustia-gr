// =============================================================
// app/[locale]/auth/confirm/page.tsx
// =============================================================
// Where the "Activate account" button of the sign-up email leads
// (supabase/templates/confirm-signup.html). The one-time token in
// the address works on any device, unlike the code of /auth/callback,
// which only works in the browser that signed up.
// =============================================================

import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import ConfirmEmail from "@/components/auth/ConfirmEmail";

type PageParams = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.confirm" });
  return { title: t("pageTitle"), robots: { index: false } };
}

export default async function ConfirmPage({ params }: { params: PageParams }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ConfirmEmail />;
}
