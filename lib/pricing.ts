// =============================================================
// lib/pricing.ts
// =============================================================
// What the price pages share: the three price groups and how prices
// are written. The prices themselves are PLAN_OPTIONS in constants.ts.
// =============================================================

import { PLAN_OPTIONS, type Category, type PlanOption } from "@/lib/constants";

export type TierId = Category["tier"];

export const TIERS = [
  { id: "light",       picture: "cleaning",   label: "tierLightLabel",       examples: "tierLightExamples",       popular: false },
  { id: "trades",      picture: "plumber",    label: "tierTradesLabel",      examples: "tierTradesExamples",      popular: true  },
  { id: "specialists", picture: "renovation", label: "tierSpecialistsLabel", examples: "tierSpecialistsExamples", popular: false },
] as const satisfies readonly { id: TierId; picture: string; label: string; examples: string; popular: boolean }[];

/** 12 → "€12", 12.5 → "€12.50" */
export function euros(amount: number): string {
  return `€${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

/** How much cheaper a month is than with the shortest period, in whole % */
export function savedPercent(plan: PlanOption, tier: TierId): number {
  const shortest = PLAN_OPTIONS.reduce((a, b) => (b.months < a.months ? b : a));
  const full = (shortest.total[tier] / shortest.months) * plan.months;
  return Math.floor((1 - plan.total[tier] / full) * 100);
}
