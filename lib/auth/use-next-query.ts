// =============================================================
// lib/auth/use-next-query.ts
// =============================================================
// "?next=/path" of the current page, for the links between sign-in
// and sign-up: without it, someone who was sent to /login and has no
// account yet would lose the way back. Empty when there is none.
// =============================================================
"use client";

import { useSyncExternalStore } from "react";
import { safeNextPath } from "@/lib/auth/next-path";

const never = () => () => {}; // the address does not change while the page is open

export function useNextQuery(): string {
  // Read in the browser, so that both pages can stay prerendered
  const next = safeNextPath(new URLSearchParams(useSyncExternalStore(never, () => window.location.search, () => "")).get("next"));
  return next ? `?next=${encodeURIComponent(next)}` : "";
}
