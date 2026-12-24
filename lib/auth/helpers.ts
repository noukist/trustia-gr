// =============================================================
// lib/auth/helpers.ts — Shared auth utility functions
// =============================================================
// All functions here use the BROWSER Supabase client and should
// only be called from "use client" components / event handlers.
//
// Functions:
//   signInWithGoogle()      — OAuth via Google
//   signInWithFacebook()    — OAuth via Facebook
//   signInWithEmail()       — Email + password sign-in
//   signUpWithEmail()       — Email + password registration
//   resetPassword()         — Send password-reset email
//   signOut()               — Clear session
//   getCurrentUser()        — Return the currently signed-in user
//   getUserRole()           — "professional" | "customer" | null
//
// OAuth redirect:
//   Both OAuth helpers redirect to /auth/callback, which is the
//   server route handler that exchanges the code for a session,
//   creates the customer record if needed, and redirects the user
//   to / or /dashboard based on their role.
// =============================================================

import { clearDraft } from "@/lib/registration-draft";
import { rememberNextPath } from "@/lib/auth/next-path";
import { OFFERS_TEXT } from "@/lib/consent";
import { forgetPushDevice } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

// ---------------------------------------------------------------
// OAuth — Social providers
// ---------------------------------------------------------------

/** Sign in (or sign up) via Google OAuth. Redirects browser away. */
export async function signInWithGoogle(back?: string) {
  rememberNextPath(back);
  const supabase = createClient();
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

/** Sign in (or sign up) via Facebook OAuth. Redirects browser away. */
export async function signInWithFacebook(back?: string) {
  rememberNextPath(back);
  const supabase = createClient();
  return supabase.auth.signInWithOAuth({
    provider: "facebook",
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

// ---------------------------------------------------------------
// Email / password
// ---------------------------------------------------------------

/** Sign in with email + password. Returns user/session or an error. */
export async function signInWithEmail(email: string, password: string) {
  const supabase = createClient();
  return supabase.auth.signInWithPassword({ email, password });
}

/**
 * Create a new account with email + password.
 * Supabase sends a verification email. With our template its link opens
 * /auth/confirm; Supabase's own template comes back to /auth/callback.
 */
export async function signUpWithEmail(email: string, password: string, wantsOffers: boolean, locale: string, next: string | null = null) {
  const supabase = createClient();
  return supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      // "News and offers" box: the answer, which text was shown and in which
      // language. The database keeps it with the date (handle_new_user, 030).
      // "english" picks the language of the sign-in emails (supabase/templates/).
      data: {
        marketing_consent: wantsOffers, consent_text: OFFERS_TEXT.id, locale,
        ...(locale === "en" && { english: true }),
        // The page that asked for the account, e.g. a painter's profile. The email may be
        // opened on another device, so it travels with the account. ConfirmEmail.tsx uses and removes it.
        ...(next && { came_from: next }),
      },
    },
  });
}

/**
 * Send a password-reset email.
 * The link in the email redirects to /auth/reset-password.
 */
export async function resetPassword(email: string) {
  const supabase = createClient();
  return supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth/reset-password`,
  });
}

// ---------------------------------------------------------------
// Session management
// ---------------------------------------------------------------

/** Sign out the current user and clear all session cookies. */
export async function signOut() {
  await forgetPushDevice(); // while we still know who it is
  clearDraft();              // answers with a name and a phone, see lib/registration-draft.ts
  const supabase = createClient();
  return supabase.auth.signOut();
}

/** Return the currently authenticated User, or null if not signed in. */
export async function getCurrentUser() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

// ---------------------------------------------------------------
// Role detection
// ---------------------------------------------------------------

/**
 * Determine whether the current user is a professional or a customer.
 *
 * Logic: if a row exists in the `professionals` table with this
 * user's auth ID, they are a professional — otherwise a customer.
 *
 * Returns:
 *   "professional" — user has a row in professionals
 *   "customer"     — authenticated but no professional profile
 *   null           — not authenticated
 */
export async function getUserRole(): Promise<"professional" | "customer" | null> {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("professionals")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  return data ? "professional" : "customer";
}
