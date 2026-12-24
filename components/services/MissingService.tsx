// =============================================================
// components/services/MissingService.tsx
// =============================================================
// "Which service is missing?" under the list of all services. One field,
// no account, no email (migration 115). If we already have what they
// typed, it shows that instead of sending.
//
// /services?missing=… fills the field in: the search of the homepage leads
// here when no service has the typed name.
// =============================================================

"use client";

import { useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import Button from "@/components/ui/Button";
import { useCategories } from "@/components/CategoriesProvider";
import { Link } from "@/i18n/navigation";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import type { SiteCategory } from "@/lib/categories";
import { normalize } from "@/lib/location";
import { useSay } from "@/lib/say";
import { createClient } from "@/lib/supabase/client";

/** Up to three services whose name holds what was typed, or the other way round */
function alreadyHere(typed: string, categories: SiteCategory[]): SiteCategory[] {
  const want = normalize(typed);
  if (want.length < 3) return [];
  return categories.filter((c) => [c.nameEl, c.nameEn].some((n) => {
    const name = normalize(n);
    return name.includes(want) || want.includes(name);
  })).slice(0, 3);
}

export default function MissingService() {
  const say        = useSay();
  const en         = useLocale() === "en";
  const categories = useCategories();
  const [name, setName]     = useState((useSearchParams().get("missing") ?? "").slice(0, 60));
  const [have, setHave]     = useState<SiteCategory[]>([]);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError]   = useState("");
  const box = useRef<HTMLElement>(null);
  useKeepFocus(box, status, status !== "sending");

  async function send(e: React.FormEvent | null, anyway = false) {
    e?.preventDefault();
    setError("");
    if (normalize(name).length < 3) return setError(say("Γράψε την υπηρεσία, με τρία γράμματα ή περισσότερα.", "Write the service, with three letters or more."));
    const found = anyway ? [] : alreadyHere(name, categories);
    setHave(found);
    if (found.length) return;

    setStatus("sending");
    const { error: failed } = await createClient().rpc("suggest_service", { p_name: name });
    if (!failed) return setStatus("sent");
    setStatus("idle");
    setError(failed.message === "bad_name"
      ? say("Γράψε μόνο το όνομα της υπηρεσίας, χωρίς τηλέφωνο, email ή link.", "Write only the name of the service, without a phone, email or link.")
      : say("Δεν στάλθηκε. Δοκίμασε ξανά σε λίγο.", "It was not sent. Please try again in a while."));
  }

  return (
    <section ref={box} id="missing" style={{ scrollMarginTop: "96px", maxWidth: "560px", margin: "0 auto", padding: "1.5rem", border: "1.5px solid var(--color-border)", borderRadius: "14px", backgroundColor: "var(--color-bg-elevated, #fff)", color: "var(--color-text)" }}>
      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.0625rem", fontWeight: 700 }}>{say("Ποια υπηρεσία λείπει;", "Which service is missing?")}</h2>
      {status === "sent" ? (
        <p role="status" style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.6, overflowWrap: "anywhere" }}>
          {say(`Το κρατήσαμε: «${name.trim()}». Ευχαριστούμε! Έτσι ξέρουμε τι να προσθέσουμε.`, `Noted: “${name.trim()}”. Thank you! This is how we know what to add.`)}
        </p>
      ) : (
        <form onSubmit={(e) => void send(e)} noValidate>
          <label htmlFor="missing-service" style={{ display: "block", margin: "0 0 0.75rem", fontSize: "0.875rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
            {say("Αν δεν βρήκες αυτό που ψάχνεις, γράψ' το μας με δυο λέξεις.", "If you did not find what you need, tell us in a couple of words.")}
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <input id="missing-service" value={name} maxLength={60} autoComplete="off" disabled={status === "sending"}
              placeholder={say("π.χ. επισκευή ποδηλάτων", "e.g. bicycle repair")}
              aria-invalid={!!error} aria-describedby={error ? "missing-error" : undefined}
              onChange={(e) => { setName(e.target.value); setHave([]); setError(""); }}
              style={{ flex: "1 1 200px", minWidth: 0, minHeight: "44px", padding: "0.5rem 0.875rem", border: "1.5px solid var(--color-border)", borderRadius: "10px", backgroundColor: "transparent", color: "inherit", fontSize: "1rem", fontFamily: "inherit" }} />
            <Button type="submit" loading={status === "sending"}>{say("Στείλε", "Send")}</Button>
          </div>
        </form>
      )}
      {have.length > 0 && (
        <div role="status" style={{ marginTop: "0.875rem", fontSize: "0.9375rem", lineHeight: 1.6 }}>
          {say("Μήπως ψάχνεις:", "Are you looking for:")}{" "}
          {have.map((c, i) => <span key={c.id}>{i > 0 && ", "}<Link href={`/services?category=${c.id}`} style={{ color: "var(--color-primary-text, var(--color-primary-dark))", fontWeight: 600 }}>{en ? c.nameEn : c.nameEl}</Link></span>)};
          <div style={{ marginTop: "0.5rem" }}><Button size="sm" variant="outline" onClick={() => void send(null, true)}>{say("Όχι, λείπει κάτι άλλο", "No, something else is missing")}</Button></div>
        </div>
      )}
      {error && <p id="missing-error" role="alert" style={{ margin: "0.625rem 0 0", fontSize: "0.875rem", fontWeight: 600, color: "var(--color-danger)" }}>{error}</p>}
    </section>
  );
}
