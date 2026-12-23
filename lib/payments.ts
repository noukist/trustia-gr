// =============================================================
// lib/payments.ts
// =============================================================
// One switch for the subscription payments.
//
// true  = the site is a demo: every payment method is shown and can be
//         tried from start to finish, but nothing is charged or saved
//         (components/payments/PaymentDemo.tsx), and /api/checkout
//         refuses to open a real Stripe page even if keys exist.
// false = real payments. Before that: set STRIPE_SECRET_KEY and
//         STRIPE_WEBHOOK_SECRET on the server, and see
//         MANUAL_PAYMENTS_READY in app/[locale]/dashboard/page.tsx for
//         the bank, IRIS and PayPal details.
// =============================================================

export const PAYMENTS_DEMO = true;
