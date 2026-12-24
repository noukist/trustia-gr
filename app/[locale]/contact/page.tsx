// app/[locale]/contact/page.tsx — Επικοινωνία / Contact
import PageHead from "@/components/ui/PageHead";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Link } from "@/i18n/navigation";
import { LifeBuoy, Mail } from "lucide-react";
import { setRequestLocale } from "next-intl/server";
import ContactForm from "@/components/contact/ContactForm";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata({
    locale, path: "/contact",
    title: locale === "en" ? "Contact" : "Επικοινωνία",
    description: locale === "en"
      ? "Questions about a booking, your profile or a subscription? Write to the Trustia.gr team."
      : "Ερώτηση για μια κράτηση, το προφίλ ή τη συνδρομή σου; Γράψε στην ομάδα του Trustia.gr.",
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);
  setRequestLocale(locale);
  return (
    <div className="page">
      <PageHead title={say("Επικοινωνία", "Contact")} picture="mail">
        {say("Γράψε μας και σου απαντάει άνθρωπος, συνήθως σε 2 εργάσιμες.", "Write to us and a person answers you, usually within 2 working days.")}
      </PageHead>
      <div className="stack">
        {/* Most questions already have an answer */}
        <ul className="sheet rows">
          <li><Link href="/help"><LifeBuoy size={20} aria-hidden="true" /><strong>{say("Ψάξε πρώτα στη βοήθεια", "Look in the help first")}</strong></Link></li>
          <li><a href="mailto:info@trustia.gr"><Mail size={20} aria-hidden="true" /><strong>info@trustia.gr</strong></a></li>
        </ul>
        <ContactForm locale={locale} />
      </div>
    </div>
  );
}
