// =============================================================
// components/professionals/PlanCards.tsx
// =============================================================
// The three price groups with a choice of 3, 6 or 12 months.
// One choice holds for all three cards, so they can be compared, and
// it travels to the registration (?plan=...).
//
// `choose={false}` (the page /professionals): no choice of months. Somebody
// who is still deciding whether to join at all was shown nine radio buttons
// before a single customer. There each card says one thing: what a month
// costs once the free months are over, with the yearly plan the registration
// starts from anyway. The full choice stays on /professionals/pricing, one
// link away.
//
// Prices come from the database, see lib/pricing.ts.
// Used on /professionals and /professionals/pricing.
// =============================================================

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useSay } from "@/lib/say";
import { useCategories } from "@/components/CategoriesProvider";
import ObjectPicture from "@/components/three/ObjectPicture";
import { usePlans } from "@/components/PlansProvider";
import { TIERS, euros, savedPercent, type PlanOption } from "@/lib/pricing";

export default function PlanCards({ choose = true }: { choose?: boolean }) {
  const t   = useTranslations("professionals");
  const say = useSay();
  const categories = useCategories();
  const count = (tier: string) => categories.filter((c) => c.tier === tier).length;
  const [chosen, setChosen] = useState<PlanOption["id"]>("annual"); // same default as the registration
  const plans = usePlans();
  const plan = plans.find((p) => p.id === chosen)!;

  return (<>
    <div className={choose ? "plans" : "plans short"}>
      <style>{`
        .plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 1.25rem; margin-bottom: 2rem; }
        .plan-card { position: relative; display: flex; flex-direction: column; gap: 1.25rem; padding: 1.75rem; border-radius: var(--corner); background: var(--color-bg-elevated); border: 2px solid var(--color-border); }
        .plans.short .plan-card { gap: 0.75rem; padding: 1.5rem 1.25rem; border-color: transparent; }
        .plans.short { margin-bottom: 0.25rem; }
        .plans.short h2 { margin-top: 0; }
        .plan-card.top { border-color: var(--color-primary); }
        .plan-tag { position: absolute; top: -2px; right: 1.25rem; padding: 0.25rem 0.875rem; border-radius: 0 0 8px 8px; background: var(--color-primary-fill); color: #fff; font-size: 0.75rem; font-weight: 700; }
        .plan-card h2 { margin: 0.5rem 0 0.25rem; font-size: 1.125rem; font-weight: 800; color: var(--color-text); }
        .plan-small { margin: 0; font-size: 0.8125rem; line-height: 1.5; color: var(--color-text-muted); }
        /* two lines for everyone, so the prices line up side by side */
        @media (min-width: 900px) { .plan-examples { min-height: 3em; } }
        .plan-price { margin: 0; font-size: 2.25rem; font-weight: 800; line-height: 1.1; color: var(--color-text); font-variant-numeric: tabular-nums; }
        .plan-price span { font-size: 0.9375rem; font-weight: 500; color: var(--color-text-muted); }
        .plan-options { display: grid; gap: 0.5rem; min-width: 0; /* a fieldset is as wide as its longest line */ margin: 0; padding: 0; border: 0; }
        .plan-option { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.625rem; min-height: 48px; padding: 0.5rem 0.875rem; border-radius: 10px; border: 1.5px solid var(--color-border); background: var(--color-bg-elevated); cursor: pointer; font-size: 0.9375rem; color: var(--color-text); }
        .plan-option:hover { border-color: var(--color-primary); }
        .plan-option:has(input:checked) { border-color: var(--color-primary); background: var(--color-primary-bg); font-weight: 700; }
        .plan-option:has(input:focus-visible) { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        .plan-option input { width: 18px; height: 18px; margin: 0; accent-color: var(--color-primary); }
        .plan-option b { margin-left: auto; font-variant-numeric: tabular-nums; }
        .plan-save { padding: 0.0625rem 0.4375rem; border-radius: 4px; background: var(--color-accent); color: var(--color-on-accent); font-size: 0.75rem; font-weight: 700; white-space: nowrap; }
        .plan-go { display: block; margin-top: auto; padding: 0.8125rem; text-align: center; border-radius: 10px; border: 2px solid var(--color-primary); color: var(--color-primary-text); font-weight: 700; text-decoration: none; }
        .plan-card.top .plan-go { background: var(--color-primary-fill); color: #fff; }
        .plan-count { display: inline-block; padding: 0.375rem 0; font-size: 0.875rem; font-weight: 700; color: var(--color-primary-text); text-decoration: underline; text-underline-offset: 3px; }
      `}</style>

      {TIERS.map((tier) => (
        <div key={tier.id} className={choose && tier.popular ? "plan-card top" : "plan-card"}>
          {choose && tier.popular && <span className="plan-tag">{t("pricingPopular")}</span>}

          <div>
            {choose && <ObjectPicture name={tier.picture} size={88} />}
            <h2>{t(tier.label)}</h2>
            <p className="plan-small plan-examples">{t(tier.examples)}</p>
            <Link href={`/professionals/pricing#${tier.id}`} className="plan-count">
              {say(`Δες και τις ${count(tier.id)} κατηγορίες`, `See all ${count(tier.id)} categories`)}
            </Link>
          </div>

          {/* The price of the chosen period */}
          <div aria-live="polite">
            <p className="plan-price">{euros(plan.perMonth[tier.id])} <span>{t("pricingPerMonth")}</span></p>
            <p className="plan-small">
              {choose
                ? say(`${euros(plan.total[tier.id])} συνολικά για ${plan.months} μήνες, με ΦΠΑ`, `${euros(plan.total[tier.id])} in total for ${plan.months} months, VAT included`)
                // Without the choice: say when the price starts to count
                : say(`Όταν τελειώσουν οι δωρεάν μήνες: ${euros(plan.total[tier.id])} για ${plan.months} μήνες, με ΦΠΑ`, `Once the free months are over: ${euros(plan.total[tier.id])} for ${plan.months} months, VAT included`)}
            </p>
          </div>

          {choose && (
            <fieldset className="plan-options">
              <legend className="sr-only">{say("Διάρκεια", "Duration")}: {t(tier.label)}</legend>
              {plans.map((option) => {
                const saved = savedPercent(plans, option, tier.id);
                return (
                  <label key={option.id} className="plan-option">
                    <input type="radio" name={`plan-${tier.id}`} value={option.id} checked={option.id === chosen} onChange={() => setChosen(option.id)} />
                    {say(`${option.months} μήνες`, `${option.months} months`)}
                    {saved > 0 && <span className="plan-save">−{saved}%</span>}
                    <b>{euros(option.total[tier.id])}</b>
                  </label>
                );
              })}
            </fieldset>
          )}

          {choose && <Link href={`/register/professional?plan=${chosen}`} className="plan-go">{t("pricingStartFree")}</Link>}
        </div>
      ))}
    </div>
    {/* Without the choice: one link to the page that has it, for all three */}
    {!choose && <Link href="/professionals/pricing" className="quiet-link">{say("Για 3 ή 6 μήνες; Δες όλες τις τιμές", "For 3 or 6 months? See all prices")}</Link>}
  </>);
}
