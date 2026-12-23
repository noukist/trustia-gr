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
// It holds a name and a phone, so it lives for a day at most. It is
// deleted when the registration is done, on sign-out, and by "Start
// over". Nothing is sent to us before the last button.
// =============================================================

const KEY    = "trustia_registration";
const MAX_MS = 24 * 60 * 60 * 1000;

export interface RegistrationDraft<T> {
  data: Partial<T>;
  step: number;
  /** Who recommended us: the ?ref= of the first visit */
  ref:  string | null;
}

export function saveDraft<T>(draft: RegistrationDraft<T>): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...draft, savedAt: Date.now() })); } catch { /* private mode or full: the form still works */ }
}

export function loadDraft<T>(): RegistrationDraft<T> | null {
  try {
    const draft = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!draft?.data || typeof draft.step !== "number") return null;
    if (Date.now() - draft.savedAt < MAX_MS) return draft;
    clearDraft();
  } catch { /* unreadable: as if there were none */ }
  return null;
}

export function clearDraft(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
