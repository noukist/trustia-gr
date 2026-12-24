// app/[locale]/contact/page.tsx — Επικοινωνία / Contact
import PictureGroup from "@/components/three/PictureGroup";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Link } from "@/i18n/navigation";
import { Mail, MapPin, Clock, LifeBuoy } from "lucide-react";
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
    <div style={{ maxWidth: "760px", margin: "0 auto", padding: "4rem 1.5rem" }}>
      <div className="page-top">
       <div>
      <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", marginBottom: "0.5rem", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600 }}>
        {say("Υποστήριξη", "Support")}
      </p>
      <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.625rem" }}>
        {say("Επικοινωνία", "Contact")}
      </h1>
      <p style={{ fontSize: "1rem", color: "var(--color-text-muted)", margin: 0, lineHeight: 1.6 }}>
        {say("Γράψε μας από τη φόρμα και σου απαντάει άνθρωπος, συνήθως σε 2 εργάσιμες.", "Write to us with the form and a person answers you, usually within 2 working days.")}
      </p>
       </div>
       <PictureGroup main="mail" left="phone" right="clock" size={210} />
      </div>

      {/* Contact cards */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap:                 "1.25rem",
          marginBottom:        "3rem",
        }}
      >
        {/* Email */}
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            padding:         "1.5rem",
            display:         "flex",
            flexDirection:   "column",
            gap:             "0.75rem",
          }}
        >
          <div
            style={{
              width:           "44px",
              height:          "44px",
              borderRadius:    "12px",
              backgroundColor: "var(--color-primary-bg)",
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
            }}
          >
            <Mail size={20} style={{ color: "var(--color-primary-text)" }} />
          </div>
          <div>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.25rem", fontSize: "0.9375rem" }}>
              Email
            </p>
            <a
              href="mailto:info@trustia.gr"
              style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}
            >
              info@trustia.gr
            </a>
          </div>
        </div>

        {/* Help articles: most questions already have an answer */}
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            padding:         "1.5rem",
            display:         "flex",
            flexDirection:   "column",
            gap:             "0.75rem",
          }}
        >
          <div
            style={{
              width:           "44px",
              height:          "44px",
              borderRadius:    "12px",
              backgroundColor: "var(--color-primary-bg)",
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
            }}
          >
            <LifeBuoy size={20} style={{ color: "var(--color-primary-text)" }} />
          </div>
          <div>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.25rem", fontSize: "0.9375rem" }}>
              {say("Βοήθεια", "Help")}
            </p>
            <Link
              href="/help"
              style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}
            >
              {say("Βρες απάντηση αμέσως", "Find an answer now")}
            </Link>
          </div>
        </div>

        {/* Location */}
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            padding:         "1.5rem",
            display:         "flex",
            flexDirection:   "column",
            gap:             "0.75rem",
          }}
        >
          <div
            style={{
              width:           "44px",
              height:          "44px",
              borderRadius:    "12px",
              backgroundColor: "var(--color-primary-bg)",
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
            }}
          >
            <MapPin size={20} style={{ color: "var(--color-primary-text)" }} />
          </div>
          <div>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.25rem", fontSize: "0.9375rem" }}>
              {say("Εδρα", "Based in")}
            </p>
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", margin: 0 }}>
              {say("Θεσσαλονίκη, Ελλάδα", "Thessaloniki, Greece")}
            </p>
          </div>
        </div>

        {/* Hours */}
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            padding:         "1.5rem",
            display:         "flex",
            flexDirection:   "column",
            gap:             "0.75rem",
          }}
        >
          <div
            style={{
              width:           "44px",
              height:          "44px",
              borderRadius:    "12px",
              backgroundColor: "var(--color-primary-bg)",
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
            }}
          >
            <Clock size={20} style={{ color: "var(--color-primary-text)" }} />
          </div>
          <div>
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.25rem", fontSize: "0.9375rem" }}>
              {say("Απόκριση", "Reply time")}
            </p>
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", margin: 0 }}>
              {say("Συνήθως σε 2 εργάσιμες", "Usually within 2 working days")}
            </p>
          </div>
        </div>
      </div>

      {/* Contact form */}
      <ContactForm locale={locale} />

      <div style={{ paddingTop: "1.5rem", borderTop: "1px solid var(--color-border)", marginTop: "1.5rem" }}>
        <Link href="/" style={{ color: "var(--color-primary-text)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
          {say("← Αρχική", "← Home")}
        </Link>
      </div>
    </div>
  );
}
