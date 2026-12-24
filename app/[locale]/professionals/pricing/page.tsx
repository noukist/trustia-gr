// =============================================================
// app/[locale]/professionals/pricing/page.tsx
// =============================================================
// Prices in detail: the three groups, which categories belong to each
// one, and the usual questions about paying. Public, linked from /professionals
// ("See all N categories") and from the footer.
//
// Prices: from the database, see lib/pricing.ts.
// =============================================================

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ChevronDown } from "lucide-react";
import PaymentDemo from "@/components/payments/PaymentDemo";
import Button from "@/components/ui/Button";
import PageHead from "@/components/ui/PageHead";
import { getCategories } from "@/lib/categories-server";
import { formatter } from "@/lib/format";
import { INTRO_PRICE, INTRO_PRICE_KEPT, TIERS, annualOf } from "@/lib/pricing";
import { getPlans } from "@/lib/prices-server";
import { PAYMENTS_DEMO } from "@/lib/payments";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  const categories = await getCategories();
  return pageMetadata({
    locale, path: "/professionals/pricing",
    title: en ? "Prices and categories for professionals" : "Τιμές και κατηγορίες για επαγγελματίες",
    description: en
      ? `What each of the ${categories.length} categories pays for 6 or 12 months. VAT included, no commission, first 6 months free.`
      : `Τι πληρώνει κάθε μία από τις ${categories.length} κατηγορίες για 6 ή 12 μήνες. Τιμές με ΦΠΑ, χωρίς προμήθεια, οι πρώτοι 6 μήνες δωρεάν.`,
  });
}

export default async function PricingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("professionals");
  const categories = await getCategories();
  const plans = await getPlans();
  const { price } = formatter(locale === "en");
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);

  // Answers only what the site already promises or the registration already does
  const policy = [
    {
      q: say("Τι πληρώνω στην αρχή;", "What do I pay at the start?"),
      a: say(
        "Τίποτα. Οι πρώτοι 6 μήνες είναι δωρεάν, και οι 12 για τους πρώτους 150 επαγγελματίες. Δεν χρειάζεται κάρτα.",
        "Nothing. The first 6 months are free, 12 for the first 150 professionals. No card is needed.",
      ),
    },
    {
      q: say("Τι γίνεται μετά τους δωρεάν μήνες;", "What happens after the free months?"),
      a: say(
        "Διαλέγεις 6 ή 12 μήνες και πληρώνεις μία φορά για όλη την περίοδο. Αν δεν διαλέξεις, το προφίλ σου δεν διαγράφεται, απλώς σταματά να εμφανίζεται.",
        "You choose 6 or 12 months and pay once for the whole period. If you do not choose, your profile is not deleted. It just stops appearing.",
      ),
    },
    {
      q: say("Κρατάτε προμήθεια από τις δουλειές μου;", "Do you take a commission on my jobs?"),
      a: say(
        "Όχι. Ο πελάτης πληρώνει εσένα απευθείας και κρατάς ολόκληρο το ποσό.",
        "No. The customer pays you directly and you keep the whole amount.",
      ),
    },
    {
      q: say("Πώς βρίσκω την τιμή μου;", "How do I find my price?"),
      a: say(
        "Βρες το επάγγελμά σου στις λίστες πιο πάνω. Αν κάνεις κι άλλα, όσα είναι στην ίδια ομάδα τα πληρώνεις μία φορά. Αν είναι σε δύο ομάδες, πληρώνεις και τις δύο.",
        "Find your trade in the lists above. If you do other work too, trades in the same group are paid once. If they are in two groups, you pay for both.",
      ),
    },
    {
      q: say("Περιλαμβάνεται ο ΦΠΑ;", "Is VAT included?"),
      a: say("Ναι. Το ποσό που βλέπεις είναι το τελικό.", "Yes. The amount you see is the final one."),
    },
    {
      q: say("Θα ανέβει η τιμή αργότερα;", "Will the price go up later?"),
      a: `${say("Μπορεί, γιατί η σημερινή είναι τιμή γνωριμίας. Όσο τρέχει η συνδρομή σου δεν αλλάζει.", "It may, because today's is an introductory price. It does not change while your subscription runs.")} ${t("pricingFoundingNote")}`,
    },
  ];

  // The payment demo needs one example: the yearly plan of the middle group
  const example = annualOf(plans);

  return (
    <div className="wall">
      <div className="page stack">
        <PageHead title={say("Τι πληρώνει κάθε επάγγελμα", "What each trade pays")} picture="coins">
          {say(
            "Οι πρώτοι 6 μήνες είναι δωρεάν. Μετά πληρώνεις την τιμή της ομάδας σου, με ΦΠΑ, και τίποτα από τις δουλειές σου.",
            "The first 6 months are free. After that you pay the price of your group, VAT included, and nothing from your jobs.",
          )}
        </PageHead>

        {/* Before the first amount: these are not the prices of always */}
        <section className="sheet part" aria-labelledby="intro-price">
          <h2 id="intro-price">{say("Τιμή γνωριμίας", "Introductory price")}</h2>
          <p style={{ margin: 0, fontSize: "var(--type-2)", lineHeight: 1.5 }}>{say(...INTRO_PRICE)} {say(...INTRO_PRICE_KEPT)}</p>
        </section>

        {TIERS.map((tier) => (
          <section key={tier.id} id={tier.id} className="sheet part" style={{ scrollMarginTop: "5rem" }}>
            <h2>{t(tier.label)}</h2>
            <ul className="prices">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <span>{say(`${plan.months} μήνες`, `${plan.months} months`)}</span>
                  <b>{price(plan.total[tier.id])}</b>
                  <span>{say(`${price(plan.perMonth[tier.id])} τον μήνα`, `${price(plan.perMonth[tier.id])} a month`)}</span>
                </li>
              ))}
            </ul>
            {/* Pressing a trade starts the registration with it already chosen */}
            <ul className="words">
              {categories.filter((c) => c.tier === tier.id).map((cat) => (
                <li key={cat.id}><Link href={`/register/professional?category=${cat.id}`} className="quiet-link">{say(cat.nameEl, cat.nameEn)}</Link></li>
              ))}
            </ul>
          </section>
        ))}

        <section className="sheet part">
          <h2>{say("Συχνές ερωτήσεις", "Common questions")}</h2>
          {policy.map((item) => (
            <details key={item.q} className="question">
              <summary>{item.q}<ChevronDown size={20} aria-hidden="true" /></summary>
              <p>{item.a}</p>
            </details>
          ))}
          <Link href="/register/professional" style={{ display: "inline-block", marginTop: "1.25rem" }}><Button variant="primary" size="lg">{say("Ξεκίνα δωρεάν", "Get started free")}</Button></Link>
        </section>

        {PAYMENTS_DEMO && (
          <section id="payment-demo" className="sheet part">
            <h2>{say("Δοκίμασε την πληρωμή", "Try the payment")}</h2>
            <p style={{ margin: "0 0 1.25rem", fontSize: "var(--type-2)", lineHeight: 1.5 }}>{say("Είναι δοκιμή, δεν χρεώνεσαι. Διάλεξε τρόπο και δες τα βήματα μέχρι την απόδειξη.", "This is a trial, nothing is charged. Choose a method and see the steps up to the receipt.")}</p>
            <PaymentDemo
              amount={example.total.trades}
              planLabel={say(`${example.months} μήνες, ${t("tierTradesLabel")}`, `${example.months} months, ${t("tierTradesLabel")}`)}
            />
          </section>
        )}
      </div>
    </div>
  );
}
