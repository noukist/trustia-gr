// =============================================================
// lib/pricing.ts
// =============================================================
// What the price pages share: the three price groups and the plans.
// How a price is written is in lib/format.ts. The prices live in the database table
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

/** Database rows as the plans on offer, shortest first. If one of their prices is missing: the built-in ones. */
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
  // Rounded a little first: for the computer 90 out of 100 saves 9.999999999999998%, which would show as 9
  return Math.floor(Math.round((1 - plan.total[tier] / full) * 1e6) / 1e4);
}

/**
 * Today's prices are introductory. No "normal" price is shown beside them,
 * because none has been decided. What it promises: a paid period is never
 * charged again (023), and the message goes out 30 days before the end (126).
 */
export const INTRO_PRICE: [el: string, en: string] = [
  "Μπορεί να αλλάξει όταν ανανεώσεις, ποτέ όσο τρέχει η συνδρομή σου. Σου γράφουμε 30 μέρες πριν τελειώσει.",
  "It may change when you renew, never while your subscription runs. We write to you 30 days before it ends.",
];
/** Who is spared: setting locked_price_places (125) */
export const INTRO_PRICE_KEPT: [el: string, en: string] = [
  "Οι πρώτοι 100 που θα πληρώσουν την κρατούν όσο υπάρχει το Trustia και ανανεώνουν.",
  "The first 100 who pay keep it for as long as Trustia runs and they renew.",
];
