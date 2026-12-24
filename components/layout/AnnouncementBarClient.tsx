// =============================================================
// components/layout/AnnouncementBarClient.tsx
// =============================================================
// Client wrapper for the announcement bar.
// Handles the dismiss (×) button — once dismissed, the bar is
// hidden for the rest of the session via sessionStorage.
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";

interface Props {
  id:      string;
  text:    string;
  linkUrl: string | null;
}

// Whether a bar was closed lives in sessionStorage, and here where that is blocked
const closed    = new Set<string>();
const listeners = new Set<() => void>();
function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}
function isDismissed(key: string): boolean {
  try { return closed.has(key) || sessionStorage.getItem(key) !== null; } catch { return closed.has(key); }
}

/** Hides a bar closed earlier in this visit before the first paint, so that does not shift the page either */
const hideScript = (key: string) =>
  `try{if(sessionStorage.getItem(${JSON.stringify(key).replace(/</g, "\\u003c")}))document.getElementById("announcement").style.display="none"}catch(e){}`;

export default function AnnouncementBarClient({ id, text, linkUrl }: Props) {
  const say = useSay();
  const storageKey = `announcement_dismissed_${id}`;

  // The server always sends the bar. If it only appeared once React had
  // started, it would push the page down under the visitor's finger, and
  // a quick first click on "Search" would miss the button.
  const dismissed = useSyncExternalStore(subscribe, () => isDismissed(storageKey), () => false);

  function dismiss() {
    try { sessionStorage.setItem(storageKey, "1"); } catch { /* private mode: closed until reload */ }
    closed.add(storageKey);
    listeners.forEach((tell) => tell());
  }

  if (dismissed) return null;

  return (
    <>
    <div
      id="announcement"
      suppressHydrationWarning // the script below may have hidden it already
      role="region"
      aria-label={say("Ανακοίνωση", "Announcement")}
      style={{
        backgroundColor: "var(--color-deep)", // gold is only for calling (app/globals.css, ONE LOOK)
        color:           "#fff",
        padding:         "0.55rem 1rem",
        display:         "flex",
        alignItems:      "center",
        justifyContent:  "center",
        gap:             "0.75rem",
        fontSize:        "0.875rem",
        fontWeight:      500,
        lineHeight:      1.4,
        position:        "relative",
      }}
    >
      {/* Message — optionally a link */}
      {linkUrl ? (
        <a
          href={linkUrl}
          style={{
            color:          "inherit", // white on gold was too faint to read
            textDecoration: "underline",
            textUnderlineOffset: "3px",
          }}
        >
          {text}
        </a>
      ) : (
        <span>{text}</span>
      )}

      {/* Dismiss button */}
      <button
        type="button"
        onClick={dismiss}
        aria-label={say("Κλείσιμο ανακοίνωσης", "Close announcement")}
        style={{
          position:        "absolute",
          right:           "0.75rem",
          top:             "50%",
          transform:       "translateY(-50%)",
          background:      "transparent",
          border:          "none",
          color:           "inherit",
          cursor:          "pointer",
          padding:         "0.25rem",
          display:         "flex",
          alignItems:      "center",
        }}
      >
        <X size={16} />
      </button>
    </div>
    <script dangerouslySetInnerHTML={{ __html: hideScript(storageKey) }} />
    </>
  );
}
