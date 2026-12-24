// =============================================================
// components/dashboard/PlanChooser.tsx
// =============================================================
// Client component — the professional picks a 6 or 12-month plan.
// The old plan of 3 months stays as it is for whoever chose it, until they
// pick another one or renew.
//
// Used in the subscription tab of the dashboard:
//   • before the first payment, to change the plan picked at sign-up
//   • near or after the end of a paid period, to renew
//   • for older accounts that have no subscription yet
//
// Nothing is charged here. The database function
// choose_subscription_plan() (migration 023) prepares the row to pay
// for, and the page then shows the payment button.
//
// The prices are the person's own (my_subscription_prices, migration 042):
// a kept price or a discount is already in them (migration 125).
// =============================================================

"use client";

import { useState }       from "react";
import { useFormat } from "@/lib/format";
import { useRouter }      from "next/navigation";
import { createClient }   from "@/lib/supabase/client";
import type { PlanOption } from "@/lib/pricing";
import type { StoredPlan } from "@/lib/constants";
import { useSay }         from "@/lib/say";
import Button             from "@/components/ui/Button";

type PlanId = PlanOption["id"];

interface PlanChooserProps {
  tier:    "light" | "trades" | "specialists";
  plans:   PlanOption[];
  /** The plan already saved, or null when a new period must be started */
  current: StoredPlan | null;
}

export default function PlanChooser({ tier, plans, current }: PlanChooserProps) {
  const say    = useSay();
  const { price } = useFormat();
  const router = useRouter();
  const [picked, setPicked] = useState<PlanId>(plans.find((p) => p.id === current)?.id ?? "annual");
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState("");

  async function save() {
    setSaving(true);
    setError("");
    const plan = plans.find((p) => p.id === picked)!;
    const { error: rpcError } = await createClient().rpc("choose_subscription_plan", {
      p_billing_plan:   picked,
      p_expected_total: plan.total[tier],
    });
    if (rpcError) {
      console.error("[PlanChooser]", rpcError.message);
      if (rpcError.message === "price_changed") {
        setError(say("Η τιμή μόλις άλλαξε. Δες τη νέα και διάλεξε ξανά.", "The price has just changed. See the new one and choose again."));
        router.refresh();
      } else {
        setError(say("Το πλάνο δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "The plan was not saved. Please try again."));
      }
    } else {
      router.refresh(); // the server page reads the new row
    }
    setSaving(false);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
      {current === "monthly" && (
        <p style={{ fontSize: "0.875rem", color: "var(--color-text)", margin: 0 }}>
          {say("Έχεις διαλέξει 3 μήνες και ισχύει κανονικά. Αν θέλεις, το αλλάζεις σε 6 ή 12. Τους 3 μήνες δεν τους δίνουμε πια, οπότε μετά δεν γυρίζεις πίσω.",
            "You chose 3 months and that still stands. If you like, change it to 6 or 12. We no longer offer 3 months, so you cannot change back.")}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label={say("Πλάνο συνδρομής", "Subscription plan")}
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "0.625rem" }}
      >
        {plans.map((plan) => {
          const active = plan.id === picked;
          return (
            <label
              key={plan.id}
              style={{
                border:          `2px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
                backgroundColor: active ? "var(--color-primary-bg)" : "transparent",
                borderRadius:    "12px",
                padding:         "0.875rem 1rem",
                cursor:          "pointer",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 700, color: "var(--color-text)" }}>
                <input
                  type="radio"
                  name="subscription-plan"
                  checked={active}
                  onChange={() => setPicked(plan.id)}
                  style={{ accentColor: "var(--color-primary)" }}
                />
                {say(plan.labelEl, `${plan.months} months`)}
              </span>
              <span style={{ display: "block", marginTop: "0.25rem", fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
                {price(plan.total[tier])} ({price(plan.perMonth[tier])}/{say("μήνα", "month")})
              </span>
            </label>
          );
        })}
      </div>

      <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
        {say("Οι τιμές είναι με ΦΠΑ.", "Prices include VAT.")}
      </p>

      {/* Hidden while the saved plan is the picked one: there is nothing to save */}
      {picked !== current && (
        <div>
          <Button onClick={save} disabled={saving}>
            {saving ? say("Αποθήκευση…", "Saving…") : say("Επιλογή αυτού του πλάνου", "Choose this plan")}
          </Button>
        </div>
      )}
      {error && <p role="alert" style={{ color: "var(--color-danger-text)", fontSize: "0.8125rem", margin: 0 }}>{error}</p>}
    </div>
  );
}
