// =============================================================
// components/dashboard/FavouriteReview.tsx
// =============================================================
// The professional puts one review first on their profile (migration 181).
// The page says that it was their choice. It hides nothing and changes no
// stars. When the author changes the review, it is no longer the first.
// =============================================================

"use client";

import { useState } from "react";
import { Pin } from "lucide-react";
import Button from "@/components/ui/Button";
import { ActionResult } from "@/components/booking/BookingActions";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";

export default function FavouriteReview({ reviewId, on }: { reviewId: string; on: boolean }) {
  const say = useSay();
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [failed,  setFailed]  = useState(false);

  async function pick() {
    setWorking(true); setFailed(false);
    const { error } = await createClient().rpc("pick_favourite_review", { p_review_id: on ? null : reviewId });
    setWorking(false);
    if (error) { console.error("[FavouriteReview]", error.message); return setFailed(true); }
    router.refresh(); // the one before is no longer the first
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem 0.75rem" }}>
      {on && <b style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{say("Φαίνεται πρώτη στο προφίλ σου", "Shown first on your profile")}</b>}
      <Button size="sm" variant={on ? "ghost" : "outline"} icon={on ? undefined : Pin} loading={working} onClick={pick}>
        {on ? say("Να μην είναι πρώτη", "Do not show it first") : say("Βάλ’ την πρώτη", "Show it first")}
      </Button>
      {failed && <ActionResult ok={false}>{say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "It was not saved. Please try again.")}</ActionResult>}
    </div>
  );
}
