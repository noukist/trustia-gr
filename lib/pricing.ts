// =============================================================
// lib/pricing.ts
// =============================================================
// What the price pages share: the three price groups, the plans and how
// prices are written. The prices live in the database table
// subscription_prices and change in the admin tab "Τιμές". PLAN_OPTIONS
// in constants.ts stands in when the database cannot be reached.
//
//   Server:  const plans = await getPlans()   (lib/prices-server.ts)
//   Client:  const plans = usePlans()          (components/PlansProvider.tsx)
// =============================================================

import { PLAN_OPTIONS, type Category, type PlanOption } from "@/lib/constants";

export type TierId = Category["tier"];
export type { PlanOption };
export const BUILT_IN_PLANS: PlanOption[] = PLAN_OPTIONS;

/** A row of the table `subscription_prices` */
interface PriceRow { tier: string; billing_plan: string; months: number; total: number }
export const PRICE_COLUMNS = "tier,billing_plan,months,total";

/** Database rows as plans, shortest first. If one of the nine prices is missing: the built-in ones. */
export function toPlans(rows: unknown): PlanOption[] {
  if (!Array.isArray(rows)) return BUILT_IN_PLANS;
  const plans = BUILT_IN_PLANS.map((plan) => {
    const total = { ...plan.total }, perMonth = { ...plan.perMonth };
    for (const tier of Object.keys(total) as TierId[]) {
      const row = (rows as PriceRow[]).find((r) => r.tier === tier && r.billing_plan === plan.id);
      if (!row || !(Number(row.total) > 0)) return null;
      total[tier]    = Number(row.total);
      perMonth[tier] = Math.round((total[tier] / plan.months) * 100) / 100;
    }
    return { ...plan, total, perMonth };
  });
  return plans.every((p) => p !== null) ? plans : BUILT_IN_PLANS;
}

/** The plan that every "from … a month" speaks of */
export const annualOf = (plans: PlanOption[]): PlanOption => plans.find((p) => p.id === "annual")!;

export const TIERS = [
  { id: "light",       picture: "cleaning",   label: "tierLightLabel",       examples: "tierLightExamples",       popular: false },
  { id: "trades",      picture: "plumber",    label: "tierTradesLabel",      examples: "tierTradesExamples",      popular: true  },
  { id: "specialists", picture: "renovation", label: "tierSpecialistsLabel", examples: "tierSpecialistsExamples", popular: false },
] as const satisfies readonly { id: TierId; picture: string; label: string; examples: string; popular: boolean }[];

/** 12 → "€12", 12.5 → "€12.50" */
export function euros(amount: number): string {
  return `€${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

/** The price groups of some trades, each once, the group of the first trade first */
export const groupsOf = (categories: Pick<Category, "id" | "tier">[], ids: string[]): TierId[] =>
  [...new Set(ids.flatMap((id) => categories.find((c) => c.id === id)?.tier ?? []))];

/** One plan for trades of these groups: every group is paid once, as private.price_for_trades() adds them (163) */
export function sumOf(plan: PlanOption, groups: TierId[]): { total: number; perMonth: number } {
  const cents = groups.reduce((sum, tier) => sum + Math.round(plan.total[tier] * 100), 0);
  return { total: cents / 100, perMonth: Math.round(cents / plan.months) / 100 };
}

/** How much cheaper a month is than with the shortest period, in whole % */
export function savedPercent(plans: PlanOption[], plan: PlanOption, tier: TierId): number {
  const shortest = plans.reduce((a, b) => (b.months < a.months ? b : a));
  const full = (shortest.total[tier] / shortest.months) * plan.months;
  return Math.floor((1 - plan.total[tier] / full) * 100);
}
