// =============================================================
// components/PlansProvider.tsx
// =============================================================
// Hands the subscription prices, read once in app/[locale]/layout.tsx,
// to every client component. Server components call getPlans().
// =============================================================

"use client";

import { createContext, useContext, type ReactNode } from "react";
import { BUILT_IN_PLANS, type PlanOption } from "@/lib/pricing";

const Plans = createContext<PlanOption[]>(BUILT_IN_PLANS);

export default function PlansProvider({ plans, children }: { plans: PlanOption[]; children: ReactNode }) {
  return <Plans.Provider value={plans}>{children}</Plans.Provider>;
}

/** The plans on offer, shortest first */
export const usePlans = () => useContext(Plans);
