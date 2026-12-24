// =============================================================
// components/booking/CustomerFact.tsx
// =============================================================
// One fact beside a request, for the professional: how many appointments
// this customer has had, or that the account is new (customer_facts() in
// migration 157). Quiet on purpose: every honest customer starts as new.
// Not a rating, and nothing when there is nothing to say.
// =============================================================

export interface Fact { booking_id: string; done: number; is_new: boolean }

export default function CustomerFact({ fact, en }: { fact: Fact | null | undefined; en: boolean }) {
  const text = !fact ? null
    : fact.done === 1 ? (en ? "Has had 1 appointment" : "Έχει κάνει 1 ραντεβού")
    : fact.done > 1   ? (en ? `Has had ${fact.done} appointments` : `Έχει κάνει ${fact.done} ραντεβού`)
    : fact.is_new     ? (en ? "New account" : "Νέος λογαριασμός") : null;
  return text && <span style={{ fontSize: "0.8125rem", fontWeight: 400, color: "var(--color-text-muted)" }}>{text}</span>;
}
