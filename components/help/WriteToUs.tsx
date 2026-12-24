// =============================================================
// components/help/WriteToUs.tsx
// =============================================================
// "Write to a person", at the end of every help page. Always visible:
// nobody has to fight the help to reach us.
// =============================================================

import { Mail } from "lucide-react";
import Button from "@/components/ui/Button";
import { useSay } from "@/lib/say";

export default function WriteToUs() {
  const say = useSay();
  return (
    <aside style={{ marginTop: "2.5rem", padding: "1.25rem", borderRadius: "var(--corner)", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1rem" }}>
      <p style={{ flex: "1 1 240px", margin: 0, lineHeight: 1.55 }}>
        <strong style={{ display: "block" }}>{say("Δεν βρήκες αυτό που θέλεις;", "Did not find what you need?")}</strong>
        {say("Σου απαντάει άνθρωπος, συνήθως σε 2 εργάσιμες.", "A person answers you, usually within 2 working days.")}
      </p>
      <Button href="/contact"><Mail size={16} aria-hidden="true" />{say("Γράψε σε άνθρωπο", "Write to a person")}</Button>
    </aside>
  );
}
