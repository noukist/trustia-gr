// tests/unit/prices.spec.ts
// Prices: how they are written, added up and compared (lib/pricing.ts, lib/format.ts, lib/bookings.ts)
import { expect, test } from "@playwright/test";
import { PLAN_OPTIONS, type PlanOption } from "@/lib/constants";
import { formatter } from "@/lib/format";
import { priceText, totalText } from "@/lib/bookings";
import { BUILT_IN_PLANS, annualOf, groupsOf, savedPercent, sumOf, toPlans } from "@/lib/pricing";
import { el, en, plain } from "./lib";

/** What the database answers for the built-in plans, with some prices changed */
const rows = (change: (tier: string, plan: PlanOption) => number | string | null = () => null) =>
  PLAN_OPTIONS.flatMap((plan) => Object.entries(plan.total).map(([tier, total]) =>
    ({ tier, billing_plan: plan.id, months: plan.months, total: change(tier, plan) ?? total })));
/** Two plans of 6 and 12 months with these totals for the group "trades" */
const pair = (six: number, twelve: number): PlanOption[] =>
  BUILT_IN_PLANS.map((p) => ({ ...p, total: { ...p.total, trades: p.months === 6 ? six : twelve } }));

test("a price in Greek and in English, cents only when there are any", () => {
  const cases: [number | string, string, string][] = [
    [12, "12 €", "€12"], [2.75, "2,75 €", "€2.75"], [2.5, "2,50 €", "€2.50"], ["84.00", "84 €", "€84"],
    [1234.5, "1.234,50 €", "€1,234.50"], [0, "0 €", "€0"], [19.999, "20 €", "€20"],
  ];
  for (const [amount, greek, english] of cases) {
    expect(plain(formatter(false).price(amount))).toBe(greek);
    expect(plain(formatter(true).price(amount))).toBe(english);
  }
});

test("a service: free, by agreement, or its price", () => {
  expect(priceText(null, el)).toBe("Κατόπιν συνεννόησης");
  expect(priceText(0, el)).toBe("Δωρεάν");
  expect(priceText(0, en)).toBe("Free");
  expect(plain(priceText(45, el))).toBe("45 €");
});

test("the total of several services", () => {
  expect(plain(totalText([{ price: 0.1 }, { price: 0.2 }], el))).toBe("0,30 €");
  expect(plain(totalText([{ price: 40 }, { price: null }], el))).toBe("40 € + κατόπιν συνεννόησης");
  expect(totalText([{ price: null }], en)).toBe("By agreement");
  expect(totalText([], el)).toBe("Κατόπιν συνεννόησης");
  expect(totalText([{ price: 0 }, { price: 0 }], el)).toBe("Δωρεάν");
});

test("only 6 and 12 months are sold, and 12 is the yearly one", () => {
  expect(BUILT_IN_PLANS.map((p) => p.months)).toEqual([6, 12]);
  expect(annualOf(BUILT_IN_PLANS).months).toBe(12);
});

test("prices from the database replace the built-in ones, also written as text", () => {
  const plans = toPlans(rows((tier, plan) => (tier === "trades" && plan.months === 12 ? "100.00" : null)));
  expect(annualOf(plans).total.trades).toBe(100);
  expect(annualOf(plans).perMonth.trades).toBe(8.33);
});

test("one price missing, zero, negative or no answer: the built-in prices, never half of each", () => {
  expect(toPlans(null)).toBe(BUILT_IN_PLANS);
  expect(toPlans([])).toBe(BUILT_IN_PLANS);
  expect(toPlans(rows().slice(1))).toBe(BUILT_IN_PLANS);
  for (const wrong of [0, -5, "abc"])
    expect(toPlans(rows((tier, plan) => (tier === "light" && plan.months === 6 ? wrong : null)))).toBe(BUILT_IN_PLANS);
});

test("several trades: every price group is paid once", () => {
  const trades = [{ id: "plumber", tier: "trades" }, { id: "electrician", tier: "trades" }, { id: "cleaning", tier: "light" }] as Parameters<typeof groupsOf>[0];
  expect(groupsOf(trades, ["plumber", "electrician"])).toEqual(["trades"]);
  expect(groupsOf(trades, ["cleaning", "plumber", "electrician"])).toEqual(["light", "trades"]);
  expect(groupsOf(trades, ["unknown"])).toEqual([]);

  const year = annualOf(BUILT_IN_PLANS);
  expect(sumOf(year, ["trades"]).total).toBe(year.total.trades);
  expect(sumOf(year, ["light", "trades"]).total).toBe(year.total.light + year.total.trades);
  expect(sumOf({ ...year, total: { ...year.total, light: 0.1, trades: 0.2 } }, ["light", "trades"]).total).toBe(0.3);
  expect(sumOf(year, [])).toEqual({ total: 0, perMonth: 0 });
});

test("how much is saved: never more than the truth, and a whole percent stays whole", () => {
  expect(savedPercent(pair(50, 84), pair(50, 84)[1], "trades")).toBe(16);
  expect(savedPercent(pair(60, 100), pair(60, 100)[1], "trades")).toBe(16); // 16.67
  expect(savedPercent(pair(50, 50), pair(50, 50)[0], "trades")).toBe(0);    // the shortest itself
  // Every whole percent from 0 to 90, on a price of 100
  for (let percent = 0; percent <= 90; percent++) {
    const plans = pair(50, 100 - percent);
    expect(savedPercent(plans, plans[1], "trades"), `${percent}%`).toBe(percent);
  }
});
