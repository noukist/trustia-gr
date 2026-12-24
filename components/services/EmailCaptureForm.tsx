// =============================================================
// components/services/EmailCaptureForm.tsx
// =============================================================
// Client Component — handles the email notification sign-up form
// shown in the ZeroResults state on the services page.
//
// WHY THIS IS A SEPARATE CLIENT COMPONENT
//   app/services/page.tsx is an async Server Component.
//   React Server Components cannot contain event handlers like
//   onSubmit. By extracting this interactive piece into its own
//   "use client" module, the parent page stays a pure Server
//   Component while the form gets full client-side interactivity.
//
// DATA FLOW
//   Calls saveNotificationRequest (Server Action) which INSERTs
//   into the notification_requests table.  RLS allows anon +
//   authenticated users to insert; see migration 018.
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import { useLocale }                         from "next-intl";
import React, { useState }                   from "react";
import { Mail, Check, Loader2 }              from "lucide-react";
import { saveNotificationRequest }           from "@/app/actions/save-notification-request";

interface EmailCaptureFormProps {
  /** Greek name of the category the user searched for (display only) */
  categoryName: string;
  /** Category slug / ID stored in the DB (e.g. "plumber") */
  categoryId:   string;
  /** Location display name (empty string if no location was set) */
  location:     string;
  /** The point of the location, when the search knows it */
  lat:          number | null;
  lng:          number | null;
}

export default function EmailCaptureForm({
  categoryName,
  categoryId,
  location,
  lat,
  lng,
}: EmailCaptureFormProps) {
  const say = useSay();
  const locale = useLocale();
  const [email,     setEmail]     = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;

    // Client-side format guard before hitting the server
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(say("Παρακαλώ εισάγετε έγκυρο email.", "Please enter a valid email."));
      return;
    }

    setError("");
    setLoading(true);

    try {
      const result = await saveNotificationRequest({
        email:      email.trim(),
        categoryId,
        location:   location ?? "",
        lat,
        lng,
        locale,
      });

      if (!result.ok) {
        setError(say("Κάτι πήγε στραβά. Δοκιμάστε ξανά.", "Something went wrong. Please try again."));
        return;
      }

      setSubmitted(true);
    } catch {
      setError(say("Κάτι πήγε στραβά. Δοκιμάστε ξανά.", "Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div
        style={{
          display:         "flex",
          alignItems:      "center",
          justifyContent:  "center",
          gap:             "0.5rem",
          padding:         "0.75rem 1rem",
          backgroundColor: "var(--color-success-bg)",
          border:          "1.5px solid var(--color-success-border)",
          borderRadius:    "10px",
          color:           "var(--color-success-text)",
          fontWeight:      600,
          fontSize:        "0.875rem",
        }}
      >
        <Check size={16} />
        {say("Θα σας ειδοποιήσουμε μόλις βρεθεί επαγγελματίας", "We will email you as soon as we find a professional")}: {categoryName}
        {location ? `, ${location}` : ""}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
    >
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <input
          type="email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); setError(""); }}
          placeholder="email@example.com"
          aria-label={say("Το email σας", "Your email")}
          required
          disabled={loading}
          style={{
            flex:         "1 1 180px",
            minWidth:     0,
            padding:      "0.5rem 0.875rem",
            border:       `1.5px solid ${error ? "var(--color-danger-text)" : "var(--color-border)"}`,
            borderRadius: "8px",
            fontSize:     "0.875rem",
            fontFamily:   "inherit",
            outline:      "none",
            color:        "var(--color-text)",
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            display:         "inline-flex",
            alignItems:      "center",
            gap:             "0.375rem",
            padding:         "0.5rem 1rem",
            backgroundColor: "var(--color-primary-fill)",
            color:           "#fff",
            border:          "none",
            borderRadius:    "8px",
            fontSize:        "0.875rem",
            fontWeight:      600,
            fontFamily:      "inherit",
            cursor:          loading ? "wait" : "pointer",
            whiteSpace:      "nowrap",
          }}
        >
          {loading ? (
            <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
          ) : (
            <Mail size={14} aria-hidden="true" />
          )}
          {say("Ειδοποίηση", "Notify me")}
        </button>
      </div>

      {error && (
        <p style={{ fontSize: "0.775rem", color: "var(--color-danger-text)", margin: 0 }}>{error}</p>
      )}

      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
    </form>
  );
}
