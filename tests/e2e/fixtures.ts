// =============================================================
// tests/e2e/fixtures.ts
// =============================================================
// Every spec imports `test` and `expect` from here, not from
// "@playwright/test" (00-live-guard.spec.ts checks it).
//
// WHY
//   The tests run against the LIVE Supabase project. Until December 2026
//   each run signed people up and asked for a password reset, so real
//   emails went to a real person, and the few emails an hour that
//   Supabase allows were gone when a real customer needed one.
//
// WHAT IT DOES
//   Reading from the live project is allowed. Whatever would send an email
//   or write data from the browser is answered here and never leaves.
//   The answers have the shape of Supabase's own, so the pages behave
//   as they do for a visitor.
//
// NOT COVERED
//   Server Actions run in the Next.js server, out of reach of the browser.
//   A test must not submit the contact form or the "notify me" form.
// =============================================================

import { test as base, expect, type Route } from "@playwright/test";

/** An address that "already has an account". The domain can never receive mail (RFC 2606) */
export const TAKEN_EMAIL = "taken@example.invalid";

const CORS = {
  "access-control-allow-origin":  "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};
const answer = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });

/** Reads that Supabase receives as POST. Anything else under /rpc/ may write */
const READING_RPC = /\/rpc\/(expired_professional_ids|busy_times|similar_professionals)$/;

export const test = base.extend<{ blocked: string[] }>({
  /** What was kept from the live project, as "POST /auth/v1/signup" */
  // (Playwright calls this callback "use"; another name keeps React's lint rule out of it)
  blocked: async ({}, provide) => { await provide([]); },

  context: async ({ context, blocked }, provide) => {
    const accounts = new Set([TAKEN_EMAIL]);

    // ── Emails: sign-up, forgotten password, one-time links ──────
    await context.route(/\/auth\/v1\/(signup|recover|resend|otp|magiclink)(\?|$)/, async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return answer(route, 200, {});
      const path = new URL(request.url()).pathname;
      blocked.push(`${request.method()} ${path}`);
      if (!path.endsWith("/signup")) return answer(route, 200, {});

      // For an address that has an account Supabase gives no error, only a
      // user without identities. The register page relies on that.
      const email = String(request.postDataJSON()?.email ?? "").toLowerCase();
      const taken = accounts.has(email);
      accounts.add(email);
      const now = new Date().toISOString();
      return answer(route, 200, {
        id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "", email,
        confirmation_sent_at: now, created_at: now, updated_at: now,
        app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {},
        identities: taken ? [] : [{
          id: "00000000-0000-4000-8000-000000000002", user_id: "00000000-0000-4000-8000-000000000001",
          identity_id: "00000000-0000-4000-8000-000000000003", provider: "email",
          identity_data: { email }, created_at: now, updated_at: now, last_sign_in_at: now,
        }],
      });
    });

    // ── Data and files ───────────────────────────────────────────
    await context.route(/\/(rest|storage)\/v1\//, async (route) => {
      const request = route.request();
      const path    = new URL(request.url()).pathname;
      if (["GET", "HEAD", "OPTIONS"].includes(request.method()) || READING_RPC.test(path)) return route.fallback();
      blocked.push(`${request.method()} ${path}`);
      return answer(route, path.includes("/rpc/") ? 200 : 201, null);
    });

    await provide(context);
  },
});

export { expect };
