// =============================================================
// components/auth/OAuthTermsNote.tsx
// =============================================================
// The line under the Google (and Facebook) button. They make an account
// without the form, so its "I accept the terms" box is never shown.
// =============================================================

import { Link } from "@/i18n/navigation";
import { FACEBOOK_SIGN_IN } from "@/lib/auth/providers";
import { useSay } from "@/lib/say";

export default function OAuthTermsNote() {
  const say  = useSay();
  const via  = FACEBOOK_SIGN_IN ? say("Google ή Facebook", "Google or Facebook") : "Google";
  const link = { color: "var(--color-primary)", fontWeight: 600 };
  return (
    <p style={{ margin: "-0.75rem 0 1.25rem", fontSize: "0.75rem", lineHeight: 1.5, textAlign: "center", color: "var(--color-text-muted)" }}>
      {say(`Συνεχίζοντας με ${via} αποδέχεσαι τους`, `By continuing with ${via} you accept the`)}{" "}
      <Link href="/terms" target="_blank" style={link}>{say("Όρους Χρήσης", "Terms of Use")}</Link>{" "}
      {say("και την", "and the")}{" "}
      <Link href="/privacy" target="_blank" style={link}>{say("Πολιτική Απορρήτου", "Privacy Policy")}</Link>.
    </p>
  );
}
