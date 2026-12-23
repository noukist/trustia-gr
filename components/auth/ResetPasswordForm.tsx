// =============================================================
// components/auth/ResetPasswordForm.tsx
// =============================================================
// Client component for the reset-password flow.
// Parent (server component) handles generateMetadata.
//
// All strings come from the "auth.resetPassword" namespace.
// =============================================================

"use client";

import React, { useEffect, useRef, useState } from "react";
import { Link }             from "@/i18n/navigation";
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { createClient }     from "@/lib/supabase/client";
import { useTranslations }  from "next-intl";

export default function ResetPasswordForm() {
  const t        = useTranslations("auth.resetPassword");
  const supabase = createClient();

  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [success,  setSuccess]  = useState(false);
  const [error,    setError]    = useState("");
  // The link from the email signs the person in, for this change only.
  // "invalid": the link is old, already used, or opened in another browser.
  const [linkState, setLinkState] = useState<"checking" | "ok" | "invalid">("checking");

  // Our email carries a one-time token that works on any device. It is used only when
  // the new password is sent, because mail scanners open links before people do.
  const tokenHash = useRef<string | null>(null);

  // Without a token, getSession() waits until the client has read the code in the address
  useEffect(() => {
    let gone = false;
    tokenHash.current = new URLSearchParams(window.location.search).get("token_hash");
    if (tokenHash.current) {
      setLinkState("ok");
      return;
    }
    createClient().auth.getSession()
      .then(({ data }) => { if (!gone) setLinkState(data.session ? "ok" : "invalid"); })
      .catch(() => { if (!gone) setLinkState("invalid"); });
    return () => { gone = true; };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError(t("errorMinLength"));
      return;
    }
    if (password !== confirm) {
      setError(t("errorMismatch"));
      return;
    }

    setLoading(true);
    try {
      if (tokenHash.current) {
        const { error: linkErr } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash.current });
        // A refused token is old or used; anything else, such as no network, can be tried again
        if (linkErr?.code === "otp_expired") { setLinkState("invalid"); return; }
        if (linkErr) throw linkErr;
        tokenHash.current = null; // now signed in, a second try must not use it again
      }
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      setSuccess(true);
    } catch (err: unknown) {
      // Supabase answers in English; the usual cases get our own words
      const code = (err as { code?: string } | null)?.code;
      const name = err instanceof Error ? err.name : "";
      if (name === "AuthSessionMissingError" || code === "session_not_found") setLinkState("invalid");
      else if (code === "same_password") setError(t("errorSamePassword"));
      else if (code === "weak_password") setError(t("errorWeak"));
      else setError(t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        minHeight:       "calc(100vh - 128px)",
        display:         "flex",
        alignItems:      "center",
        justifyContent:  "center",
        padding:         "2rem 1rem",
        backgroundColor: "var(--color-bg-light)",
      }}
    >
      <div
        style={{
          width:           "100%",
          maxWidth:        "420px",
          backgroundColor: "var(--color-bg-elevated)",
          borderRadius:    "16px",
          border:          "1.5px solid var(--color-border)",
          padding:         "2.5rem 2rem",
          boxShadow:       "0 4px 24px rgba(0,0,0,0.06)",
        }}
      >
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div
            style={{
              display:         "inline-flex",
              alignItems:      "center",
              justifyContent:  "center",
              width:           "52px",
              height:          "52px",
              backgroundColor: "var(--color-primary-bg)",
              borderRadius:    "50%",
              marginBottom:    "1rem",
            }}
          >
            <Lock size={22} style={{ color: "var(--color-primary-text)" }} />
          </div>
          <h1
            style={{
              fontSize:   "1.375rem",
              fontWeight: 800,
              color:      "var(--color-text)",
              margin:     "0 0 0.375rem",
            }}
          >
            {t("title")}
          </h1>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
            {t("subtitle")}
          </p>
        </div>

        {/* Success state */}
        {success ? (
          <div style={{ textAlign: "center" }}>
            <CheckCircle2 size={48} style={{ color: "var(--color-success-text)", marginBottom: "1rem" }} />
            <p
              style={{
                fontWeight:   700,
                fontSize:     "1rem",
                color:        "var(--color-text)",
                marginBottom: "0.5rem",
              }}
            >
              {t("successTitle")}
            </p>
            <p
              style={{
                fontSize:     "0.875rem",
                color:        "var(--color-text-muted)",
                marginBottom: "1.5rem",
              }}
            >
              {t("successDesc")}
            </p>
            <Link
              href="/login"
              style={{
                display:         "inline-flex",
                alignItems:      "center",
                padding:         "0.625rem 1.5rem",
                backgroundColor: "var(--color-primary-fill)",
                color:           "#fff",
                borderRadius:    "10px",
                fontWeight:      700,
                fontSize:        "0.9375rem",
                textDecoration:  "none",
              }}
            >
              {t("successLink")}
            </Link>
          </div>
        ) : linkState === "invalid" ? (
          /* Old, used or foreign link: say so before the person types a password */
          <div role="alert" style={{ textAlign: "center" }}>
            <AlertCircle size={40} style={{ color: "var(--color-accent-text)", margin: "0 auto 0.75rem" }} />
            <p style={{ fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.5rem" }}>
              {t("invalidTitle")}
            </p>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: "0 0 1.5rem" }}>
              {t("invalidDesc")}
            </p>
            <Link
              href="/login"
              style={{
                display:         "inline-flex",
                padding:         "0.625rem 1.5rem",
                backgroundColor: "var(--color-primary-fill)",
                color:           "#fff",
                borderRadius:    "10px",
                fontWeight:      700,
                textDecoration:  "none",
              }}
            >
              {t("invalidLink")}
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            style={{ display: "flex", flexDirection: "column", gap: "1.125rem" }}
          >
            {/* Error banner */}
            {error && (
              <div
                style={{
                  display:         "flex",
                  alignItems:      "flex-start",
                  gap:             "0.5rem",
                  padding:         "0.75rem 1rem",
                  backgroundColor: "var(--color-danger-bg)",
                  border:          "1px solid var(--color-danger-border)",
                  borderRadius:    "8px",
                  color:           "var(--color-danger-text)",
                  fontSize:        "0.875rem",
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
                {error}
              </div>
            )}

            {/* New password */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
              <label
                htmlFor="password"
                style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}
              >
                {t("newPasswordLabel")}
              </label>
              <div style={{ position: "relative" }}>
                <Lock
                  size={16}
                  style={{
                    position:     "absolute",
                    left:         "0.75rem",
                    top:          "50%",
                    transform:    "translateY(-50%)",
                    color:        "var(--color-text-muted)",
                    pointerEvents:"none",
                  }}
                />
                <input
                  id="password"
                  type={showPwd ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("passwordPlaceholder")}
                  required
                  autoComplete="new-password"
                  style={{
                    width:        "100%",
                    padding:      "0.625rem 2.5rem 0.625rem 2.25rem",
                    border:       "1.5px solid var(--color-border)",
                    borderRadius: "8px",
                    fontSize:     "0.9rem",
                    fontFamily:   "inherit",
                    outline:      "none",
                    boxSizing:    "border-box",
                    color:        "var(--color-text)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? t("hidePassword") : t("showPassword")}
                  style={{
                    position:  "absolute",
                    right:     "0.25rem",
                    top:       "50%",
                    transform: "translateY(-50%)",
                    background:"none",
                    border:    "none",
                    cursor:    "pointer",
                    padding:   "0.625rem",
                    color:     "var(--color-text-muted)",
                  }}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Confirm password */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
              <label
                htmlFor="confirm"
                style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}
              >
                {t("confirmLabel")}
              </label>
              <div style={{ position: "relative" }}>
                <Lock
                  size={16}
                  style={{
                    position:     "absolute",
                    left:         "0.75rem",
                    top:          "50%",
                    transform:    "translateY(-50%)",
                    color:        "var(--color-text-muted)",
                    pointerEvents:"none",
                  }}
                />
                <input
                  id="confirm"
                  type={showPwd ? "text" : "password"}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={t("confirmPlaceholder")}
                  required
                  autoComplete="new-password"
                  style={{
                    width:        "100%",
                    padding:      "0.625rem 0.875rem 0.625rem 2.25rem",
                    border:       `1.5px solid ${confirm && confirm !== password ? "var(--color-danger-text)" : "var(--color-border)"}`,
                    borderRadius: "8px",
                    fontSize:     "0.9rem",
                    fontFamily:   "inherit",
                    outline:      "none",
                    boxSizing:    "border-box",
                    color:        "var(--color-text)",
                  }}
                />
              </div>
              {confirm && confirm !== password && (
                <p style={{ fontSize: "0.775rem", color: "var(--color-danger-text)", margin: 0 }}>
                  {t("mismatchInline")}
                </p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading || linkState === "checking"}
              style={{
                display:         "flex",
                alignItems:      "center",
                justifyContent:  "center",
                gap:             "0.5rem",
                width:           "100%",
                padding:         "0.75rem",
                backgroundColor: "var(--color-primary-fill)",
                color:           "#fff",
                border:          "none",
                borderRadius:    "10px",
                fontSize:        "0.9375rem",
                fontWeight:      700,
                fontFamily:      "inherit",
                cursor:          loading ? "wait" : "pointer",
                marginTop:       "0.25rem",
              }}
            >
              {loading
                ? <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
                : t("submit")}
            </button>

            <p style={{ textAlign: "center", fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
              <Link href="/login" style={{ color: "var(--color-primary-text)", fontWeight: 600, textDecoration: "none" }}>
                {t("back")}
              </Link>
            </p>
          </form>
        )}
      </div>

      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
    </main>
  );
}
