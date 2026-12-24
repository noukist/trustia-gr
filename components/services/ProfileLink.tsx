// =============================================================
// components/services/ProfileLink.tsx
// =============================================================
// A link to a profile that opens faster. Profiles are built again on every
// visit, so Next.js loads nothing of them early by itself. Here:
//   1. the profile starts loading when the mouse rests on the row, when a
//      finger lands on it, or when the keyboard reaches it. Not for every row
//      on the screen: each one costs the database a whole profile.
//   2. if it is not there yet after the press, its outline shows at once.
//
// WHY NOT loading.tsx: with it every answer starts as "200 OK", also for a
// profile that does not exist, and Google needs the 404.
//
// Loading early is not a visit: views are counted in the browser, after the
// page has opened (ProfileViewTracker). An early copy is kept for 30 seconds
// (staleTimes in next.config.ts).
// =============================================================

"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLinkStatus } from "next/link";
import { Link, useRouter } from "@/i18n/navigation";
import { useSay } from "@/lib/say";

/** Shorter than this, the mouse only passes by, or the finger scrolls (ms) */
const MEANT = { mouse: 80, touch: 40 };

/** People who asked their phone to save data get no guesses */
const savesData = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

export default function ProfileLink({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  const timer  = useRef<ReturnType<typeof setTimeout>>(undefined);

  // "full": the whole page. The link alone asks only for a small map of it (0.2 KB, no profile).
  // Asked again within 30 seconds, it costs nothing
  const soon = (wait: number) => {
    clearTimeout(timer.current);
    if (!savesData()) timer.current = setTimeout(() => router.prefetch(href, { kind: "full" }), wait);
  };
  const never = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Link
      href={href}
      onMouseEnter={() => soon(MEANT.mouse)}
      onMouseLeave={never}
      onTouchStart={() => soon(MEANT.touch)}
      onTouchMove={never}
      onFocus={() => soon(MEANT.mouse)}
      onBlur={never}
    >
      {children}
      <Opening />
    </Link>
  );
}

/** The outline of a profile over the list, from the press until the page is there */
function Opening() {
  const { pending } = useLinkStatus();
  const say = useSay();
  if (!pending) return null;
  // stopPropagation: React hands a press on the outline to the link around it, which would open the page again
  return createPortal(
    <div className="opening" role="status" onClick={(e) => e.stopPropagation()}>
      <span className="sr-only">{say("Ανοίγει το προφίλ…", "Opening the profile…")}</span>
      <div aria-hidden="true">
        <div className="opening-top"><div><i style={{ width: "70%", height: 38 }} /><i style={{ width: "45%" }} /><i style={{ width: "30%" }} /></div><i className="opening-face" /></div>
        <i style={{ width: "60%" }} />
        <i className="opening-card" /><i className="opening-card" />
      </div>
    </div>,
    document.body,
  );
}
