// =============================================================
// components/auth/ConfirmEmail.tsx
// =============================================================
// Uses the one-time token of the sign-up email and says how it went.
// The customer row already exists: the database makes it together
// with the account (handle_new_user).
// =============================================================

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/auth/next-path";
import { loadDraft } from "@/lib/registration-draft";
import { createClient } from "@/lib/supabase/client";

type State = "checking" | "ok" | "invalid" | "error";

// The link of the email is often opened twice: a double click, a reload. The
// token works once, so the second time was called "not valid" to someone whose
// account was just confirmed. This browser remembers the token it used, which
// opens nothing any more, and where that person was going.
const USED = "trustia_confirmed";
function remember(token: string, from: string | null) {
  try { localStorage.setItem(USED, JSON.stringify({ token, from })); } catch { /* storage is closed: only the kind answer is lost */ }
}
function usedHere(token: string): { from: string | null } | null {
  try {
    const used = JSON.parse(localStorage.getItem(USED) ?? "null");
    return used?.token === token ? { from: safeNextPath(used.from) } : null;
  } catch { return null; }
}

const button: React.CSSProperties = {
  display: "inline-flex", justifyContent: "center", padding: "0.75rem 1.5rem", borderRadius: "10px",
  border: "1.5px solid var(--color-primary)", backgroundColor: "var(--color-primary-fill)", color: "#fff",
  fontFamily: "inherit", fontSize: "0.9375rem", fontWeight: 700, textDecoration: "none", cursor: "pointer",
};
const second: React.CSSProperties = { ...button, backgroundColor: "transparent", color: "var(--color-primary-text)" };

export default function ConfirmEmail() {
  const t = useTranslations("auth.confirm");
  const locale = useLocale();
  const [state, setState] = useState<State>("checking");
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  const started = useRef(false); // the token works once, so it must not be sent twice

  const confirm = useCallback(async (): Promise<State> => {
    const token = new URLSearchParams(window.location.search).get("token_hash");
    if (!token) return "invalid";
    try {
      const { auth } = createClient();
      const { data, error } = await auth.verifyOtp({ type: "email", token_hash: token });
      if (!error) {
        // Back to what they were doing before we asked for an account. Used once, then forgotten
        const from = safeNextPath(data.user?.user_metadata?.came_from);
        remember(token, from);
        if (from) { setCameFrom(from); void auth.updateUser({ data: { came_from: null } }); }
        return "ok";
      }
      if (error.code !== "otp_expired") return "error";
      const before = usedHere(token);
      if (!before || !(await auth.getSession()).data.session) return "invalid"; // "you are signed in" must be true
      setCameFrom(before.from);
      return "ok";
    } catch {
      return "error";
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void confirm().then(setState);
  }, [confirm]);

  // The answers of a half-finished registration are kept in this browser, whatever the account remembers
  const goOn = cameFrom ?? (state === "ok" && loadDraft() ? `${locale === "en" ? "/en" : ""}/register/professional` : null);
  const toRegistration = goOn?.split("?")[0].endsWith("/register/professional");
  const Icon = state === "ok" ? CheckCircle2 : state === "checking" ? Loader2 : AlertCircle;

  return (
    <div style={{ minHeight: "calc(100vh - 128px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", backgroundColor: "var(--color-bg-light)" }}>
      <div
        role="status"
        style={{ width: "100%", maxWidth: "420px", backgroundColor: "var(--color-bg-elevated)", borderRadius: "16px", border: "1.5px solid var(--color-border)", padding: "2.5rem 1.5rem", textAlign: "center", boxShadow: "0 4px 24px rgba(0,0,0,0.06)" }}
      >
        <Icon
          size={48}
          className={state === "checking" ? "animate-spin" : undefined}
          style={{ color: state === "ok" || state === "checking" ? "var(--color-primary-text)" : "var(--color-accent-text)", margin: "0 auto 1rem" }}
        />
        {state === "checking" ? (
          <p style={{ margin: 0, color: "var(--color-text-muted)" }}>{t("checking")}</p>
        ) : (
          <>
            <h1 style={{ fontSize: "1.375rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.5rem" }}>
              {t(`${state}Title`)}
            </h1>
            <p style={{ fontSize: "0.9375rem", lineHeight: 1.6, color: "var(--color-text-muted)", margin: "0 0 1.5rem" }}>
              {t(`${state}Desc`)}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", justifyContent: "center" }}>
              {/* A plain link: the path already has its language, and the page must see the new sign-in */}
              {state === "ok" && goOn && <a href={goOn} style={button}>{t(toRegistration ? "goOnRegistration" : "goOn")}</a>}
              {state === "ok" && !goOn && (
                <>
                  <Link href="/services" style={button}>{t("okButton")}</Link>
                  <Link href="/register/professional" style={second}>{t("okPro")}</Link>
                </>
              )}
              {state === "invalid" && (
                <>
                  <Link href="/login" style={button}>{t("login")}</Link>
                  <Link href="/register" style={second}>{t("register")}</Link>
                </>
              )}
              {state === "error" && (
                <button type="button" style={button} onClick={() => { setState("checking"); void confirm().then(setState); }}>
                  {t("retry")}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
