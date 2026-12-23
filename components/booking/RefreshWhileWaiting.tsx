// =============================================================
// components/booking/RefreshWhileWaiting.tsx
// =============================================================
// Keeps an open booking page true: asks again when the person comes
// back to the tab, and every 30 seconds while an answer is expected.
// =============================================================

"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

export default function RefreshWhileWaiting({ waiting }: { waiting: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const look = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", look);
    const timer = waiting ? setInterval(look, 30_000) : undefined;
    return () => { document.removeEventListener("visibilitychange", look); clearInterval(timer); };
  }, [router, waiting]);
  return null;
}
