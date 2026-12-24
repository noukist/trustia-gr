// =============================================================
// components/professionals/PlanCards.tsx
// =============================================================
// The three price groups on /professionals. Each card says one thing: what a
// month costs once the free months are over, with the yearly plan. The other
// periods are on /professionals/pricing, one link away.
//
// Prices come from the database, see lib/pricing.ts.
// =============================================================

"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { useCategories } from "@/components/CategoriesProvider";
import { usePlans } from "@/components/PlansProvider";
import { useFormat } from "@/lib/format";
import { TIERS, annualOf } from "@/lib/pricing";

export default function PlanCards() {
  const t   = useTranslations("professionals");
  const say = useSay();
  const { price } = useFormat();
  const categories = useCategories();
  const count = (tier: string) => categories.filter((c) => c.tier === tier).length;
  const plan = annualOf(usePlans());

  return (<>
    <div className="plans">
      <style>{`
        .plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 1.25rem; margin-bottom: 0.25rem; }
        .plan-card { display: flex; flex-direction: column; gap: 0.75rem; padding: 1.5rem 1.25rem; border-radius: var(--corner); background: var(--color-bg-elevated); }
        .plan-card h2 { margin: 0 0 0.25rem; font-size: var(--type-3); font-weight: 800; color: var(--color-text); }
        .plan-small { margin: 0; font-size: var(--type-1); line-height: 1.5; color: var(--color-text-muted); }
        /* two lines for everyone, so the prices line up side by side */
        @media (min-width: 900px) { .plan-examples { min-height: 3em; } }
        .plan-price { margin: 0; font-size: 2.25rem; font-weight: 800; line-height: 1.1; color: var(--color-text); font-variant-numeric: tabular-nums; }
        .plan-price span { font-size: var(--type-2); font-weight: 500; color: var(--color-text-muted); }
      `}</style>

      {TIERS.map((tier) => (
        <div key={tier.id} className="plan-card">
          <div>
            <h2>{t(tier.label)}</h2>
            <p className="plan-small plan-examples">{t(tier.examples)}</p>
            <Link href={`/professionals/pricing#${tier.id}`} className="quiet-link">
              {say(`Δες και τις ${count(tier.id)} κατηγορίες`, `See all ${count(tier.id)} categories`)}
            </Link>
          </div>
          <div>
            <p className="plan-price">{price(plan.perMonth[tier.id])} <span>{t("pricingPerMonth")}</span></p>
            {/* Say when the price starts to count */}
            <p className="plan-small">{say(`Όταν τελειώσουν οι δωρεάν μήνες: ${price(plan.total[tier.id])} για ${plan.months} μήνες, με ΦΠΑ`, `Once the free months are over: ${price(plan.total[tier.id])} for ${plan.months} months, VAT included`)}</p>
          </div>
        </div>
      ))}
    </div>
    <Link href="/professionals/pricing" className="quiet-link">{say("Για 3 ή 6 μήνες; Δες όλες τις τιμές", "For 3 or 6 months? See all prices")}</Link>
  </>);
}
