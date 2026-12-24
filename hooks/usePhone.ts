// =============================================================
// hooks/usePhone.ts
// =============================================================
// Asking for a professional's number. The number is never in the page: it
// comes from the server action revealPhone(), which checks the sign-in and
// the daily limit first. Used by the doorbell of the results and by the
// panel of the profile, so that both follow the same rules.
// =============================================================

"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { revealPhone } from "@/app/actions/reveal-phone";

export type PhoneState = "idle" | "loading" | "revealed" | "error" | "limit";

/** `trade`: what they searched for (lib/trades.ts). `onLogin` runs when the visitor has to sign in first */
export function usePhone(professionalId: string, trade: string | null, onLogin: () => void) {
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<PhoneState>("idle");

  async function ask() {
    if (state === "revealed" || state === "loading") return;
    setState("loading");
    const result = await revealPhone(professionalId).catch(() => ({ ok: false, reason: "error" }) as const);
    if (!result.ok) {
      setState(result.reason === "login" ? "idle" : result.reason);
      if (result.reason === "login") onLogin();
      return;
    }
    setPhone(result.phone);
    setState("revealed");

    // For the professional's counter; nothing waits for it
    createClient().rpc("increment_phone_reveal", { prof_id: professionalId, p_trade: trade }).then(({ error }) => {
      if (error) console.warn("[usePhone] phone reveal track:", error.message);
    });
  }

  return { phone, state, ask };
}
