// =============================================================
// components/payments/PaymentDemo.tsx
// =============================================================
// A payment that can be tried from the choice of method to the
// receipt, without any money or real details.
//
// Used in:
//   • app/[locale]/dashboard/page.tsx (subscription tab)
//   • app/[locale]/professionals/pricing/page.tsx (public)
//
// RULES (keep them when changing this file)
//   • No input fields: nobody can type a real card, IBAN or phone here.
//   • No request leaves the browser and nothing is saved.
//   • No account number, phone or QR code that could be real.
//   • The "no charge" notice stays visible in every step.
//
// Steps: choose → confirm (looks different per method) → working →
//        [waiting: bank only, the admin confirms by hand] → done
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Building2, CreditCard, Info, Loader2, Smartphone, Wallet } from "lucide-react";
import Button from "@/components/ui/Button";
import ObjectPicture from "@/components/three/ObjectPicture";
import { useFormat } from "@/lib/format";
import { useSay } from "@/lib/say";

type Method = "card" | "iris" | "bank" | "paypal";
type Step   = "choose" | "confirm" | "working" | "waiting" | "done";

/** How long the pretend processing lasts */
const WORKING_MS = 1400;

interface PaymentDemoProps {
  /** Total in euros, VAT included */
  amount:    number;
  /** What is being paid for, e.g. "12 μήνες, Τεχνικά" */
  planLabel: string;
  /** Until when the subscription would run, already written out (dashboard only) */
  until?:    string;
}

export default function PaymentDemo({ amount, planLabel, until }: PaymentDemoProps) {
  const say = useSay();
  const { price: euro } = useFormat();
  const [method, setMethod] = useState<Method>("card");
  const [step,   setStep]   = useState<Step>("choose");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved   = useRef(false);

  // The pretend processing: moves on by itself, and stops if the page closes
  useEffect(() => {
    if (step !== "working") return;
    const timer = setTimeout(() => setStep(method === "bank" ? "waiting" : "done"), WORKING_MS);
    return () => clearTimeout(timer);
  }, [step, method]);

  // Each step replaces the previous one, so keyboard and screen reader
  // users are taken to its heading (not when the page first opens)
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [step]);

  function go(next: Step) {
    moved.current = true;
    setStep(next);
  }

  const price = euro(amount);
  const methods = [
    { id: "card"   as const, icon: CreditCard, name: say("Κάρτα", "Card"),                    note: say("Ενεργοποιείται αμέσως", "Activated at once") },
    { id: "iris"   as const, icon: Smartphone, name: "IRIS",                                  note: say("Από το κινητό σου", "From your phone") },
    { id: "bank"   as const, icon: Building2,  name: say("Τραπεζική κατάθεση", "Bank transfer"), note: say("Την επιβεβαιώνουμε εμείς", "We confirm it ourselves") },
    { id: "paypal" as const, icon: Wallet,     name: "PayPal",                                note: say("Με τον λογαριασμό σου", "With your account") },
  ];
  const chosen = methods.find((m) => m.id === method)!;

  const title = {
    choose:  say("Πώς θέλεις να πληρώσεις;", "How would you like to pay?"),
    confirm: chosen.name,
    working: say("Επεξεργασία…", "Processing…"),
    waiting: say("Περιμένουμε την κατάθεση", "Waiting for the transfer"),
    done:    say("Επιτυχία (demo)", "Success (demo)"),
  }[step];

  return (
    <div className="pay-demo">
      <style>{`
        .pay-demo { border: 1.5px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-bg); overflow: hidden; text-align: left; }
        .pay-note { display: flex; gap: 0.625rem; align-items: flex-start; padding: 0.75rem 1.25rem; background: var(--color-accent-bg); color: var(--color-text); font-size: 0.875rem; line-height: 1.5; }
        .pay-note svg { flex-shrink: 0; margin-top: 0.15rem; color: var(--color-accent-text); }
        .pay-body { padding: 1.25rem; min-height: 330px; display: flex; flex-direction: column; gap: 1rem; }
        .pay-body h3 { margin: 0; font-size: 1.125rem; font-weight: 700; color: var(--color-text); outline: none; }
        .pay-body p { margin: 0; font-size: 0.9375rem; line-height: 1.6; color: var(--color-text-muted); max-width: 60ch; }
        .pay-sum { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; flex-wrap: wrap; font-size: 0.9375rem; color: var(--color-text-muted); }
        .pay-sum b { font-size: 1.25rem; color: var(--color-text); font-variant-numeric: tabular-nums; }
        .pay-methods { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.625rem; min-width: 0; border: 0; margin: 0; padding: 0; }
        .pay-method { position: relative; display: grid; grid-template-columns: 24px minmax(0, 1fr); column-gap: 0.75rem; align-items: center; padding: 0.875rem 1rem; border: 2px solid var(--color-border); border-radius: 12px; cursor: pointer; color: var(--color-text); }
        .pay-method svg { color: var(--color-primary-text); }
        .pay-method:has(:checked) { border-color: var(--color-primary); background: var(--color-primary-bg); }
        .pay-method:has(:focus-visible) { outline: 2px solid var(--color-primary); outline-offset: 2px; }
        .pay-method input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
        .pay-method b { display: block; font-size: 0.9375rem; }
        .pay-method small { display: block; font-size: 0.8125rem; line-height: 1.4; color: var(--color-text-muted); }
        .pay-card { width: min(300px, 100%); aspect-ratio: 1.586; display: flex; flex-direction: column; justify-content: space-between; padding: 1.125rem 1.25rem; border-radius: 14px; background: var(--color-deep); color: var(--color-text-inverted); }
        .pay-card span { font-size: 0.8125rem; }
        .pay-card strong { font-size: 1.1875rem; letter-spacing: 0.08em; font-variant-numeric: tabular-nums; }
        .pay-card div { display: flex; justify-content: space-between; }
        .pay-rows { margin: 0; }
        .pay-rows div { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.25rem 1rem; padding: 0.625rem 0; border-bottom: 1px solid var(--color-border); font-size: 0.9375rem; }
        .pay-rows dt { color: var(--color-text-muted); }
        .pay-rows dd { margin: 0; font-weight: 600; color: var(--color-text); }
        .pay-rows .pay-active { padding: 0.125rem 0.625rem; border-radius: var(--radius-full); background: var(--color-primary-bg); color: var(--color-primary-text); }
        .pay-phone { width: min(260px, 100%); padding: 1.25rem; border: 6px solid var(--color-bg-dark); border-radius: 26px; display: grid; gap: 0.375rem; justify-items: center; text-align: center; color: var(--color-text); }
        .pay-phone svg { color: var(--color-primary-text); }
        .pay-phone strong { font-size: 1.5rem; font-variant-numeric: tabular-nums; }
        .pay-phone span { font-size: 0.8125rem; color: var(--color-text-muted); }
        .pay-actions { display: flex; flex-wrap: wrap; gap: 0.625rem; margin-top: auto; }
        .pay-mid { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--color-primary-text); }
        .pay-spin { animation: pay-spin 0.9s linear infinite; }
        .pay-done { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 1rem; align-items: center; }
        @keyframes pay-spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .pay-spin { animation-duration: 4s; } }
        .pay-method span { min-width: 0; overflow-wrap: anywhere; }
        @media (max-width: 520px) { .pay-body { padding: 1rem 0.75rem; } .pay-method { padding: 0.875rem 0.75rem; column-gap: 0.5rem; } .pay-methods { grid-template-columns: minmax(0, 1fr); } .pay-actions > * { width: 100%; } }
      `}</style>

      {/* Stays in every step, so no screenshot of it can pass for a real payment */}
      <div className="pay-note">
        <Info size={18} aria-hidden="true" />
        <span>
          <strong>{say("Δοκιμαστική λειτουργία: δεν υπάρχει χρέωση προς το παρόν.", "Demo mode: nothing is charged for now.")}</strong>{" "}
          {say("Δεν ζητάμε στοιχεία και δεν αποθηκεύεται τίποτα.", "We ask for no details and save nothing.")}
        </span>
      </div>

      <div className="pay-body">
        <h3 ref={heading} tabIndex={-1}>{title}</h3>

        {(step === "choose" || step === "confirm") && (
          <div className="pay-sum">
            <span>{planLabel}</span>
            <span><b>{price}</b> {say("με ΦΠΑ", "VAT included")}</span>
          </div>
        )}

        {/* ── 1. Choose a method ── */}
        {step === "choose" && (
          <>
            <fieldset className="pay-methods" aria-label={title}>
              {methods.map(({ id, icon: Icon, name, note }) => (
                <label key={id} className="pay-method">
                  <input type="radio" name="demo-payment-method" checked={method === id} onChange={() => setMethod(id)} />
                  <Icon size={22} aria-hidden="true" />
                  <span><b>{name}</b><small>{note}</small></span>
                </label>
              ))}
            </fieldset>
            <div className="pay-actions">
              <Button onClick={() => go("confirm")}>{say("Συνέχεια", "Continue")}</Button>
            </div>
          </>
        )}

        {/* ── 2. What the person would see with this method ── */}
        {step === "confirm" && (
          <>
            {method === "card" && (
              <>
                <div className="pay-card">
                  <div><span>{say("Δοκιμαστική κάρτα", "Demo card")}</span><CreditCard size={22} aria-hidden="true" /></div>
                  <strong>•••• •••• •••• DEMO</strong>
                  <div><span>TRUSTIA DEMO</span><span>••/••</span></div>
                </div>
                <p>{say("Η κάρτα είναι ήδη συμπληρωμένη. Στην κανονική λειτουργία τα στοιχεία θα τα έγραφες στη σελίδα του Stripe, όχι στο Trustia.", "The card is already filled in. In normal operation you would type its details on Stripe's page, not on Trustia.")}</p>
              </>
            )}
            {method === "iris" && (
              <>
                <div className="pay-phone">
                  <Smartphone size={26} aria-hidden="true" />
                  <span>{say("Πληρωμή προς Trustia (demo)", "Payment to Trustia (demo)")}</span>
                  <strong>{price}</strong>
                  <span>{say("Έγκριση στην εφαρμογή της τράπεζας", "Approve in your bank's app")}</span>
                </div>
                <p>{say("Στην κανονική λειτουργία εγκρίνεις το ποσό στην εφαρμογή της τράπεζάς σου.", "In normal operation you approve the amount in your bank's app.")}</p>
              </>
            )}
            {method === "bank" && (
              <>
                <dl className="pay-rows">
                  <div><dt>{say("Δικαιούχος", "Beneficiary")}</dt><dd>Trustia (demo)</dd></div>
                  <div><dt>IBAN</dt><dd>{say("Δεν υπάρχει στο demo", "None in the demo")}</dd></div>
                  <div><dt>{say("Αιτιολογία", "Reference")}</dt><dd>TRS-DEMO</dd></div>
                </dl>
                <p>{say("Στην κανονική λειτουργία κάνεις την κατάθεση από την τράπεζά σου, με αυτή την αιτιολογία.", "In normal operation you make the transfer from your bank, with this reference.")}</p>
              </>
            )}
            {method === "paypal" && (
              <p>{say("Στην κανονική λειτουργία ανοίγει η σελίδα του PayPal, συνδέεσαι εκεί και εγκρίνεις το ποσό. Εδώ η έγκριση γίνεται με ένα κουμπί.", "In normal operation PayPal's page opens, you sign in there and approve the amount. Here one button stands in for the approval.")}</p>
            )}
            <div className="pay-actions">
              <Button onClick={() => go("working")}>
                {method === "bank"
                  ? say("Έκανα την κατάθεση (δοκιμή)", "I made the transfer (demo)")
                  : say(`Δοκιμαστική πληρωμή ${price}`, `Demo payment ${price}`)}
              </Button>
              <Button variant="ghost" icon={ArrowLeft} onClick={() => go("choose")}>{say("Άλλος τρόπος", "Another method")}</Button>
            </div>
          </>
        )}

        {/* ── 3. Pretend processing ── */}
        {step === "working" && (
          <div className="pay-mid"><Loader2 size={44} className="pay-spin" aria-hidden="true" /></div>
        )}

        {/* ── 4. Bank only: somebody has to confirm it ── */}
        {step === "waiting" && (
          <>
            <p>{say("Η κατάθεση θέλει συνήθως 1 έως 2 εργάσιμες. Μόλις φανεί στον λογαριασμό, ο διαχειριστής την επιβεβαιώνει και η συνδρομή ενεργοποιείται. Πάτησε το κουμπί για να κάνεις εσύ τον διαχειριστή.", "A transfer usually takes 1 to 2 working days. Once it reaches the account, the administrator confirms it and the subscription is activated. Press the button to play the administrator.")}</p>
            <div className="pay-actions">
              <Button onClick={() => go("done")}>{say("Επιβεβαίωση (δοκιμή)", "Confirm (demo)")}</Button>
            </div>
          </>
        )}

        {/* ── 5. Receipt ── */}
        {step === "done" && (
          <>
            <div className="pay-done">
              <ObjectPicture name="done" size={88} />
              <p>{say("Έτσι φαίνεται μια συνδρομή μόλις πληρωθεί. Δεν χρεώθηκες τίποτα και δεν αποθηκεύτηκε καμία αλλαγή.", "This is how a subscription looks once it is paid. You were charged nothing and no change was saved.")}</p>
            </div>
            <dl className="pay-rows">
              <div><dt>{say("Κατάσταση", "Status")}</dt><dd className="pay-active">{say("Ενεργή (δοκιμαστικά)", "Active (demo)")}</dd></div>
              <div><dt>{say("Συνδρομή", "Subscription")}</dt><dd>{planLabel}</dd></div>
              {until && <div><dt>{say("Θα ίσχυε έως", "Would run until")}</dt><dd>{until}</dd></div>}
              <div><dt>{say("Τρόπος", "Method")}</dt><dd>{chosen.name}</dd></div>
              <div><dt>{say("Ποσό που θα πλήρωνες", "Amount you would pay")}</dt><dd>{price}</dd></div>
              <div><dt>{say("Χρεώθηκες", "You were charged")}</dt><dd>{euro(0)}</dd></div>
            </dl>
            <div className="pay-actions">
              <Button variant="outline" onClick={() => go("choose")}>{say("Δοκίμασε άλλον τρόπο", "Try another method")}</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
