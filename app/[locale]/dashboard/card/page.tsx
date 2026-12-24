// =============================================================
// app/[locale]/dashboard/card/page.tsx
// =============================================================
// Ten cards of 85 x 54 mm on an A4 page, with the professional's QR.
// On paper only the sheet is printed (see .card-sheet in globals.css).
// =============================================================

import { placeName } from "@/lib/places";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import Button from "@/components/ui/Button";
import QrCode from "@/components/qr/QrCode";
import { FROM_OWN_LINK } from "@/lib/own-link";
import { createClient } from "@/lib/supabase/server";
import { findCategory } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import PrintButton from "./PrintButton";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === "en" ? "Cards to print" : "Κάρτες για εκτύπωση", robots: { index: false } };
}

export default async function CardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/login?next=/dashboard/card`);
  const [{ data: pro }, categories] = await Promise.all([
    supabase.from("professionals").select("first_name, last_name, slug, category_id, city").eq("user_id", user.id).maybeSingle(),
    getCategories(),
  ]);
  if (!pro?.slug) redirect(`/${locale}/dashboard`);
  const category = findCategory(categories, pro.category_id);

  return (
    <div style={{ maxWidth: "900px", margin: "0 auto", padding: "1.5rem 1rem 4rem" }}>
      <div style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.5rem" }}>{say("Κάρτες για εκτύπωση", "Cards to print")}</h1>
        <p style={{ color: "var(--color-text-muted)", lineHeight: 1.6, margin: "0 0 1rem" }}>
          {say("Δέκα κάρτες σε μία σελίδα A4. Τύπωσέ τες σε χοντρό χαρτί, σε μέγεθος 100%, και κόψε στις γραμμές.", "Ten cards on one A4 page. Print them on thick paper, at 100% size, and cut along the lines.")}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
          <PrintButton />
          <Button href="/dashboard" variant="ghost">{say("Πίσω", "Back")}</Button>
        </div>
      </div>

      {/* Scrolls sideways on a phone, so the keyboard must be able to reach it */}
      <div className="card-sheet-frame" tabIndex={0} role="region" aria-label={say("Οι κάρτες σου", "Your cards")}>
        <div className="card-sheet always-light">
          {Array.from({ length: 10 }, (_, i) => (
            // The first one is read out, the other nine are the same
            <div key={i} className="card-sheet-card" aria-hidden={i > 0 || undefined}>
              <div>
                {/* The card has a fixed size: a very long name gets smaller letters, or it pushes the address off the paper */}
                <strong className="card-sheet-name" style={`${pro.first_name} ${pro.last_name}`.length > 32 ? { fontSize: "3.6mm" } : undefined}>{pro.first_name} {pro.last_name}</strong>
                <span>{[category && (locale === "en" ? category.nameEn : category.nameEl), pro.city && placeName(pro.city, locale)].filter(Boolean).join(", ")}</span>
                <span className="card-sheet-call">{say("Δες τη δουλειά μου, πάρε με τηλέφωνο, πες τη γνώμη σου.", "See my work, call me, leave a review.")}</span>
                <span className="card-sheet-site">trustia.gr</span>
              </div>
              <QrCode url={`https://www.trustia.gr/professional/${pro.slug}?${FROM_OWN_LINK}`} size="30mm" label={say("QR για το προφίλ", "QR for the profile")} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
