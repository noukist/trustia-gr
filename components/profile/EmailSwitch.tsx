// =============================================================
// components/profile/EmailSwitch.tsx
// =============================================================
// The look of one email on/off switch: icon, title, switch, a line of
// explanation (children) and the message when saving fails.
// Used by BookingEmailsSetting and OffersEmailsSetting, which do the saving.
// =============================================================

"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useSay } from "@/lib/say";

export default function EmailSwitch({ id, icon: Icon, title, on, saving, failed, onChange, children }: {
  id:       string; // also the #anchor that emails link to
  icon:     LucideIcon;
  title:    string;
  on:       boolean;
  saving:   boolean;
  failed:   boolean;
  onChange: (next: boolean) => void;
  children: ReactNode;
}) {
  const say = useSay();
  return (
    <section
      id={id}
      style={{
        scrollMarginTop: "6rem", padding: "1rem 1.25rem", borderRadius: "14px",
        border: "1.5px solid var(--color-border)", backgroundColor: "var(--color-bg)",
      }}
    >
      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: "pointer" }}>
        <Icon size={20} aria-hidden="true" style={{ color: "var(--color-primary)", flexShrink: 0 }} />
        <span style={{ flex: 1, fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
          {title}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={saving}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={`${id}-why`}
          style={{ width: "22px", height: "22px", accentColor: "var(--color-primary)", cursor: "pointer", flexShrink: 0 }}
        />
      </label>
      <p id={`${id}-why`} aria-live="polite" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", lineHeight: 1.55, color: "var(--color-text-muted)" }}>
        {children}
      </p>
      {failed && (
        <p role="alert" style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--color-danger)" }}>
          {say("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "Not saved. Please try again.")}
        </p>
      )}
    </section>
  );
}
