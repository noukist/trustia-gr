// =============================================================
// lib/supabase/on-demand.ts
// =============================================================
// The Supabase client is about 60 KB of script. The menu is on every
// page and used to load it for everybody, also for the many visitors
// who have no account and need nothing from it.
//
// withSession() waits until there is a reason: the cookie of a signed-in
// person, or another part of the page that started the client (sign-in).
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";

const STARTED = "trustia:supabase";
let started   = false;

/** Called by lib/supabase/client.ts, so that the menu notices a sign-in on the same page */
export function announceClient(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.dispatchEvent(new Event(STARTED));
}

const hasSessionCookie = () => /(?:^|;\s*)sb-[^=;]+-auth-token/.test(document.cookie);

/**
 * Runs `start` with the client once it is needed. `start` returns its own
 * clean-up; so does withSession, ready to be returned from an effect.
 */
export function withSession(start: (supabase: SupabaseClient) => () => void): () => void {
  let gone = false, loading = false;
  let stop: (() => void) | undefined;

  async function load() {
    if (loading || gone) return;
    loading = true;
    try {
      const { createClient } = await import("@/lib/supabase/client");
      if (!gone) stop = start(createClient());
    } catch {
      loading = false; // connection lost: tried again when the visitor comes back to the tab
    }
  }
  const look = () => { if (started || hasSessionCookie()) void load(); };

  look();
  window.addEventListener(STARTED, look);
  window.addEventListener("focus", look); // signed in from another tab
  return () => {
    gone = true;
    window.removeEventListener(STARTED, look);
    window.removeEventListener("focus", look);
    stop?.();
  };
}
