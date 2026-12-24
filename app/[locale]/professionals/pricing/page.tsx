// =============================================================
// app/[locale]/professionals/pricing/page.tsx
// =============================================================
// Prices in detail: the three groups, which categories belong to each
// one, and how the charge works. Public, linked from /professionals
// ("See all N categories") and from the footer.
//
// Prices: from the database, see lib/pricing.ts.
// =============================================================

import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import PlanCards from "@/components/professionals/PlanCards";
import PaymentDemo from "@/components/payments/PaymentDemo";
import ObjectPicture from "@/components/three/ObjectPicture";
import PictureGroup from "@/components/three/PictureGroup";
import { getCategories } from "@/lib/categories-server";
import { TIERS, annualOf, euros } from "@/lib/pricing";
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
      ? `What each of the ${categories.length} categories pays for 3, 6 or 12 months. VAT included, no commission, first 6 months free.`
      : `Τι πληρώνει κάθε μία από τις ${categories.length} κατηγορίες για 3, 6 ή 12 μήνες. Τιμές με ΦΠΑ, χωρίς προμήθεια, οι πρώτοι 6 μήνες δωρεάν.`,
  });
}

export default async function PricingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("professionals");
  const categories = await getCategories();
  const plans = await getPlans();
  const say = (greek: string, english: string) => (locale === "en" ? english : greek);

  // Answers only what the site already promises or the registration already does
  const policy = [
    {
      picture: "gift",
      q: say("Τι πληρώνω στην αρχή;", "What do I pay at the start?"),
      a: say(
        "Τίποτα. Οι πρώτοι 6 μήνες είναι δωρεάν, και οι 12 για τους πρώτους 150 επαγγελματίες. Δεν χρειάζεται κάρτα.",
        "Nothing. The first 6 months are free, 12 for the first 150 professionals. No card is needed.",
      ),
    },
    {
      picture: "calendar",
      q: say("Τι γίνεται μετά τους δωρεάν μήνες;", "What happens after the free months?"),
      a: say(
        "Διαλέγεις 3, 6 ή 12 μήνες και πληρώνεις μία φορά για όλη την περίοδο. Αν δεν διαλέξεις, το προφίλ σου δεν διαγράφεται, απλώς σταματά να εμφανίζεται.",
        "You choose 3, 6 or 12 months and pay once for the whole period. If you do not choose, your profile is not deleted. It just stops appearing.",
      ),
    },
    {
      picture: "coins",
      q: say("Κρατάτε προμήθεια από τις δουλειές μου;", "Do you take a commission on my jobs?"),
      a: say(
        "Όχι. Ο πελάτης πληρώνει εσένα απευθείας και κρατάς ολόκληρο το ποσό.",
        "No. The customer pays you directly and you keep the whole amount.",
      ),
    },
    {
      picture: "list",
      q: say("Πώς βρίσκω την τιμή μου;", "How do I find my price?"),
      a: say(
        "Βρες το επάγγελμά σου στις λίστες πιο πάνω. Αν κάνεις κι άλλα, όσα είναι στην ίδια ομάδα τα πληρώνεις μία φορά. Αν είναι σε δύο ομάδες, πληρώνεις και τις δύο.",
        "Find your trade in the lists above. If you do other work too, trades in the same group are paid once. If they are in two groups, you pay for both.",
      ),
    },
    {
      picture: "receipt",
      q: say("Περιλαμβάνεται ο ΦΠΑ;", "Is VAT included?"),
      a: say("Ναι. Το ποσό που βλέπεις είναι το τελικό.", "Yes. The amount you see is the final one."),
    },
    {
      picture: "trophy",
      q: say("Θα ανέβει η τιμή αργότερα;", "Will the price go up later?"),
      a: t("pricingFoundingNote"),
    },
  ];

  // The payment demo needs one example: the yearly plan of the middle group
  const example = annualOf(plans);

  return (
    <div>
      <style>{`
        .pr-wrap { max-width: 1080px; margin: 0 auto; padding: 0 1.5rem; }
        .pr-head { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 2rem; align-items: center; padding-top: 2.5rem; padding-bottom: 2.5rem; }
        .pr-head h1 { margin: 0 0 0.75rem; font-size: clamp(1.75rem, 4.5vw, 2.75rem); font-weight: 800; letter-spacing: -0.025em; line-height: 1.15; color: var(--color-text); text-wrap: balance; }
        .pr-text { margin: 0; max-width: 60ch; line-height: 1.6; color: var(--color-text-muted); }
        .pr-back { display: inline-block; margin-bottom: 1rem; padding: 0.375rem 0; font-size: 0.9375rem; font-weight: 600; color: var(--color-primary-text); text-decoration: none; }
        .pr-tier { padding: 3rem 0; scroll-margin-top: 5rem; }
        .pr-tier:nth-of-type(odd) { background: var(--color-bg-light); }
        .pr-tier h2, .pr-policy h2 { margin: 0 0 0.25rem; font-size: clamp(1.375rem, 3vw, 1.75rem); font-weight: 800; letter-spacing: -0.02em; color: var(--color-text); }
        .pr-prices { display: flex; flex-wrap: wrap; gap: 0.375rem 1.5rem; margin: 0 0 1.5rem; padding: 0; list-style: none; color: var(--color-text-muted); }
        .pr-prices b { color: var(--color-text); font-variant-numeric: tabular-nums; }
        .pr-cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 0.75rem; margin: 0; padding: 0; list-style: none; }
        .pr-cat { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; height: 100%; padding: 1rem 0.625rem; border-radius: 14px; border: 1.5px solid var(--color-border); background: var(--color-bg-elevated); text-align: center; font-size: 0.875rem; font-weight: 600; line-height: 1.3; color: var(--color-text); text-decoration: none; }
        .pr-cat > * { max-width: 100%; overflow-wrap: anywhere; }
        .pr-cat:hover, .pr-cat:focus-visible { border-color: var(--color-primary); }
        .pr-policy { padding: 3.5rem 0 4rem; }
        .pr-policy .list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 1.75rem 2.5rem; margin: 1.5rem 0 2rem; }
        .pr-policy .list > div { display: grid; grid-template-columns: 72px minmax(0, 1fr); column-gap: 1rem; grid-template-rows: auto 1fr; align-items: start; }
        .pr-policy .list > div > div { grid-row: span 2; }
        .pr-policy h3 { margin: 0; font-size: 1rem; font-weight: 700; color: var(--color-text); }
        .pr-policy .list p { margin: 0.25rem 0 0; line-height: 1.6; color: var(--color-text-muted); }
        .pr-pay { max-width: 640px; }
        .pr-pay-text { margin-bottom: 1.25rem; }
        .pr-go { display: inline-block; padding: 0.875rem 1.75rem; border-radius: 12px; background: var(--color-primary-fill); color: #fff; font-weight: 700; text-decoration: none; }
        @media (max-width: 760px) { .pr-head { grid-template-columns: minmax(0, 1fr); padding-top: 1.5rem; } .pr-head > :last-child { max-width: 240px !important; } .pr-cats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      `}</style>

      <header className="pr-wrap pr-head">
        <div>
          <Link href="/professionals" className="pr-back">{say("Για επαγγελματίες", "For professionals")}</Link>
          <h1>{say("Τι πληρώνει κάθε επάγγελμα", "What each trade pays")}</h1>
          <p className="pr-text">
            {say(
              `Οι ${categories.length} κατηγορίες χωρίζονται σε τρεις ομάδες, και κάθε ομάδα έχει μία τιμή. Προμήθεια δεν υπάρχει σε καμία. Όλες οι τιμές περιλαμβάνουν ΦΠΑ.`,
              `The ${categories.length} categories fall into three groups, and each group has one price. None of them pays a commission. All prices include VAT.`,
            )}
          </p>
        </div>
        <PictureGroup main="coins" left="calendar" right="toolbox" size={280} />
      </header>

      <div className="pr-wrap"><PlanCards /></div>

      {TIERS.map((tier) => (
        <section key={tier.id} id={tier.id} className="pr-tier">
          <div className="pr-wrap">
            <h2>{t(tier.label)}</h2>
            <ul className="pr-prices">
              {plans.map((plan) => (
                <li key={plan.id}>{say(`${plan.months} μήνες`, `${plan.months} months`)}: <b>{euros(plan.total[tier.id])}</b></li>
              ))}
            </ul>
            <ul className="pr-cats">
              {categories.filter((c) => c.tier === tier.id).map((cat) => (
                <li key={cat.id}>
                  <Link href={`/register/professional?category=${cat.id}`} className="pr-cat">
                    <ObjectPicture name={cat.picture} size={64} />
                    <span>{say(cat.nameEl, cat.nameEn)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      {/* A section of its own: the list styles of .pr-policy must not reach the demo */}
      {PAYMENTS_DEMO && (
        <section id="payment-demo" className="pr-tier">
          <div className="pr-wrap">
            <h2>{say("Δοκίμασε την πληρωμή", "Try the payment")}</h2>
            <p className="pr-text pr-pay-text">{say("Διάλεξε τρόπο και δες τα βήματα μέχρι την απόδειξη.", "Choose a method and see the steps up to the receipt.")}</p>
            <div className="pr-pay">
              <PaymentDemo
                amount={example.total.trades}
                planLabel={say(`${example.months} μήνες, ${t("tierTradesLabel")}`, `${example.months} months, ${t("tierTradesLabel")}`)}
              />
            </div>
          </div>
        </section>
      )}

      <section className="pr-policy">
        <div className="pr-wrap">
          <h2>{say("Πώς λειτουργεί η χρέωση", "How the charge works")}</h2>
          <div className="list">
            {policy.map((item) => (
              <div key={item.picture}>
                <div><ObjectPicture name={item.picture} size={72} /></div>
                <h3>{item.q}</h3>
                <p>{item.a}</p>
              </div>
            ))}
          </div>
          <Link href="/register/professional" className="pr-go">{say("Ξεκίνα δωρεάν", "Get started free")}</Link>
        </div>
      </section>
    </div>
  );
}
