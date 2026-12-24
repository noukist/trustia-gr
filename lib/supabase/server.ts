/**
 * lib/supabase/server.ts
 *
 * Server-side Supabase client — use this in:
 *   - Server Components (app/...page.tsx, app/...layout.tsx)
 *   - Route Handlers (app/api/.../route.ts)
 *   - Server Actions
 *
 * A fresh client is created on every call so that each server render gets an
 * isolated instance tied to the current request's cookies. Never share a
 * single server client across requests.
 *
 * The getAll / setAll cookie interface is required by @supabase/ssr v0.6+.
 * setAll is a no-op in Server Components (cookies cannot be mutated during
 * rendering) — the proxy.ts middleware handles token refreshes.
 *
 * Usage:
 *   import { createClient } from "@/lib/supabase/server"
 *   const supabase = await createClient()
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** A normal read takes well under a second. After this long the page says that something went wrong. */
const READ_LIMIT_MS = 8_000;

/**
 * Gives up on a read that hangs. Without it a visitor looks at an empty
 * tab for minutes, because supabase-js waits forever and then tries again.
 * Only reads: a save that was cut in the middle may have happened or not.
 */
const fetchWithLimit: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!["GET", "HEAD"].includes(init?.method ?? "GET") || !url.includes("/rest/v1/")) return fetch(input, init);
  const limit = AbortSignal.timeout(READ_LIMIT_MS);
  try {
    return await fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
  } catch (e) {
    // supabase-js repeats every failure three times, except one with this name
    if (limit.aborted) throw new DOMException(`no answer in ${READ_LIMIT_MS / 1000} seconds`, "AbortError");
    throw e;
  }
};

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithLimit },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // setAll is called from a Server Component — the cookie store is
            // read-only in that context. This is safe: token refreshes are
            // handled by the proxy middleware instead.
          }
        },
      },
    }
  );
}
