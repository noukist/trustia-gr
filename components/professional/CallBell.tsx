// =============================================================
// components/professional/CallBell.tsx
// =============================================================
// The gold doorbell next to a name in the results. One press shows the
// number under the name, as a button that calls. Who is not signed in is
// asked to, like on the profile.
// =============================================================

"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSay } from "@/lib/say";
import { usePhone } from "@/hooks/usePhone";
import LoginPromptModal from "@/components/ui/LoginPromptModal";

export default function CallBell({ professionalId, name, trade = null }: { professionalId: string; name: string; /** The trade they searched for */ trade?: string | null }) {
  const t   = useTranslations("profile");
  const say = useSay();
  const [signIn, setSignIn] = useState(false);
  const { phone, state, ask } = usePhone(professionalId, trade, () => setSignIn(true));

  return (
    <>
      {state !== "revealed" && (
        <button type="button" className="bell bell-round" onClick={ask} aria-busy={state === "loading"} aria-label={`${t("phoneBtn")}: ${name}`}>
          <Phone size={24} aria-hidden="true" />
        </button>
      )}
      {/* role=status: a screen reader hears the number without looking for it */}
      <div role="status" className={state === "idle" || state === "loading" ? undefined : "plate-number"}>
        {state === "revealed" && (
          <>
            <a href={`tel:${phone}`} className="bell"><Phone size={20} aria-hidden="true" />{phone}</a>
            <p style={{ textAlign: "center" }}>{say("Ξεκίνα με ένα ", "Start with: ")}<strong>{say("«Με στέλνει το Trustia!»", "“Trustia sent me!”")}</strong></p>
          </>
        )}
        {(state === "error" || state === "limit") && (
          <p style={{ color: "var(--color-danger-text)" }}>{t(state === "limit" ? "phoneLimit" : "phoneError")}</p>
        )}
      </div>
      {signIn && <LoginPromptModal message={t("loginToSeePhone")} onClose={() => setSignIn(false)} />}
    </>
  );
}
