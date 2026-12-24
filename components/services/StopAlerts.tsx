// =============================================================
// components/services/StopAlerts.tsx
// =============================================================
// The question and the button of /stop/<token>.
// =============================================================

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { stopAlerts } from "@/app/actions/stop-alerts";

export default function StopAlerts({ token }: { token: string }) {
  const t = useTranslations("stopAlerts");
  const [result, setResult] = useState<"done" | "failed" | null>(null);
  const [busy, start] = useTransition();
  const done = result === "done";

  return (
    <div style={{ maxWidth: "440px", width: "100%", backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "16px", padding: "2.5rem 1.5rem", textAlign: "center" }}>
      <div role="status">
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.5rem" }}>{t(done ? "done" : "title")}</h1>
        <p style={{ fontSize: "0.95rem", color: "var(--color-text-muted)", margin: "0 0 1.5rem", lineHeight: 1.6 }}>{t(done ? "doneHint" : "text")}</p>
        {result === "failed" && <p style={{ color: "var(--color-danger-text)", margin: "0 0 1rem" }}>{t("failed")}</p>}
      </div>
      {done ? (
        <Link href="/" style={{ color: "var(--color-primary-text)", fontWeight: 600 }}>{t("home")}</Link>
      ) : (
        <button type="button" disabled={busy}
          onClick={() => start(async () => { setResult((await stopAlerts(token).catch(() => ({ ok: false }))).ok ? "done" : "failed"); })}
          style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", minHeight: "44px", padding: "0.625rem 1.5rem", border: "none", borderRadius: "10px", backgroundColor: "var(--color-primary-fill)", color: "#fff", fontSize: "1rem", fontWeight: 600, fontFamily: "inherit", cursor: busy ? "wait" : "pointer" }}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {t(busy ? "busy" : "button")}
        </button>
      )}
    </div>
  );
}
