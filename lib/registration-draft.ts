// =============================================================
// lib/registration-draft.ts
// =============================================================
// The answers of /register/professional, kept on the person's own
// device so that signing in, a new account or a refresh does not
// empty the form.
//
// Why localStorage and not sessionStorage: the link of the "activate
// your account" email opens in a new tab, and sessionStorage belongs
// to one tab only.
//
// It holds a name and a phone, so it lives for 24 hours after the last
// answer. It is deleted when the registration is done, on sign-out, by
// "Start over", and by any page opened later (the header does it).
// Nothing is sent to us before the last button.
//
// A computer may be shared, so the form shows the answers by itself only
// to the person who gave them (isMine). Anybody else is asked first.
// =============================================================

const KEY    = "trustia_registration";
const TAB    = "trustia_registration_tab";     // this tab wrote the answers
const LOGIN  = "trustia_registration_login";   // this tab left the form to sign in, and when
const MAX_MS = 24 * 60 * 60 * 1000;
const LOGIN_MS = 15 * 60 * 1000;

export interface RegistrationDraft<T> {
  data: Partial<T>;
  step: number;
  /** Who recommended us: the ?ref= of the first visit */
  ref:  string | null;
  /** The account that gave the answers, or null when signed out */
  owner: string | null;
  /** When the last answer was given: opening the form again does not change it */
  savedAt: number;
}

export function saveDraft<T>(draft: RegistrationDraft<T>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
    sessionStorage.setItem(TAB, "1");
  } catch { /* private mode or full: the form still works */ }
}

export function loadDraft<T>(): RegistrationDraft<T> | null {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === null) return null;
    const draft = JSON.parse(kept);
    if (draft?.data && typeof draft.step === "number" && Date.now() - draft.savedAt < MAX_MS) return { ...draft, owner: draft.owner ?? null };
  } catch { /* unreadable: as if there were none */ }
  clearDraft();
  return null;
}

/** The form sends the person to sign in: they come back in this tab */
export function leaveForLogin(): void {
  try { sessionStorage.setItem(LOGIN, String(Date.now())); } catch { /* they will be asked */ }
}

/** Are these the answers of whoever is here now? "no": of another account. "ask": we cannot know */
export function isMine(draft: RegistrationDraft<unknown>, userId: string | null): "yes" | "no" | "ask" {
  if (draft.owner) return draft.owner === userId ? "yes" : "no";
  try {
    if (userId === null) return sessionStorage.getItem(TAB) ? "yes" : "ask";
    const left = Number(sessionStorage.getItem(LOGIN));
    sessionStorage.removeItem(LOGIN);
    return Date.now() - left < LOGIN_MS ? "yes" : "ask";
  } catch { return "ask"; }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(TAB);
    sessionStorage.removeItem(LOGIN);
  } catch { /* nothing was kept */ }
}
