// =============================================================
// app/[locale]/profile/page.tsx
// =============================================================
// Customer profile page — auth-gated Server Component.
//
// AUTH FLOW
//   1. No session               → redirect /[locale]/login?next=/[locale]/profile
//   2. Session + professional   → redirect /[locale]/dashboard  (pros have their own page)
//   3. Session + customer only  → render profile editor
//
// SECTIONS
//   • Avatar header card
//   • Stats strip: total bookings + member-since date
//   • My Bookings shortcut card
//   • Personal info form + Change Password (CustomerProfileForm)
//
// DATA FETCHED
//   - auth user (id, email, created_at, user_metadata for OAuth name/avatar)
//   - customers row (may be null for brand-new OAuth users)
//   - bookings count (0 if no customer row yet)
// =============================================================

import type { Metadata }                     from "next";
import { redirect }                          from "next/navigation";
import { Link }                              from "@/i18n/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient }                      from "@/lib/supabase/server";
import EmailSettings from "@/components/profile/EmailSettings";
import CustomerProfileForm                   from "@/components/profile/CustomerProfileForm";
import { formatter } from "@/lib/format";
import PageHead from "@/components/ui/PageHead";
import { CalendarDays, ChevronRight }        from "lucide-react";
import DeleteAccount                         from "@/components/profile/DeleteAccount";

// Dynamic metadata — layout template appends "| Trustia.gr"
export async function generateMetadata({ params }: { params: PageParams }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "myProfile" });
  return { title: t("title") };
}

// Next.js 16: params is a Promise
type PageParams = Promise<{ locale: string }>;

export default async function ProfilePage({
  params,
}: {
  params: PageParams;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t        = await getTranslations("myProfile");
  const supabase = await createClient();

  // ── 1. Auth check ────────────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login?next=/${locale}/profile`);
  }

  // ── 2. Professional guard — pros belong in /dashboard ────────
  const { data: proRow } = await supabase
    .from("professionals")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (proRow) {
    redirect(`/${locale}/dashboard`);
  }

  // ── 3. Fetch customer row (may be null for new OAuth users) ──
  const { data: customer } = await supabase
    .from("customers")
    .select("id, display_name, phone, email")
    .eq("user_id", user.id)
    .maybeSingle();

  // ── Derived values ────────────────────────────────────────────
  const displayName      = customer?.display_name ?? (user.user_metadata?.full_name as string) ?? "";
  const phone            = customer?.phone ?? "";
  const email            = customer?.email ?? user.email ?? "";

  // OAuth detection — email is locked on Google / Facebook accounts
  const provider = user.app_metadata?.provider as string | undefined;
  const isOAuth  = provider === "google" || provider === "facebook";

  return (
    <div className="page">
      <PageHead title={t("title")}>{email}</PageHead>
      <div className="stack">
        <ul className="sheet rows">
          <li><Link href="/my-bookings"><CalendarDays size={20} aria-hidden="true" /><strong style={{ flex: 1 }}>{t("viewBookings")}</strong><ChevronRight size={18} aria-hidden="true" /></Link></li>
        </ul>

        {/* ── Editable form + change password (Client Component) ── */}
        <CustomerProfileForm
          userId={user.id}
          customerId={customer?.id ?? null}
          initialDisplayName={displayName}
          initialPhone={phone}
          initialEmail={email}
          isOAuth={isOAuth}
        />

        {/* ── Which emails this person gets ── */}
        <EmailSettings userId={user.id} />

        <DeleteAccount />
      </div>
    </div>
  );
}
